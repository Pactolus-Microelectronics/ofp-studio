#![no_std]
//! The calculations of OFP Studio as WebAssembly. The app copies bytes into the fixed areas `CARD`, `TEXT`
//! and `NOTE`, calls a function, and copies the answer out. No function takes an address.
use core::fmt::Write;
use ofp::native::{self, Native, Refusal, Source};

const TEXT_ROOM: usize = 65_536;
#[unsafe(no_mangle)]
pub static mut CARD: [u8; 1024] = [0; 1024];
#[unsafe(no_mangle)]
pub static mut TEXT: [u8; TEXT_ROOM] = [0; TEXT_ROOM];
#[unsafe(no_mangle)]
pub static mut FROM: [u8; 320] = [0; 320];
/// An OFP profile in plain numbers: second, source, speed, four ticks, vdd, vddq, year, month, day, 11 letters.
#[unsafe(no_mangle)]
pub static mut NOTE: [u16; 23] = [0; 23];

// The page has one thread, and every function here ends before the next one starts. So nobody else holds these.
fn card() -> &'static mut [u8; 1024] { unsafe { &mut *&raw mut CARD } }
fn text() -> &'static mut [u8; TEXT_ROOM] { unsafe { &mut *&raw mut TEXT } }
fn note() -> &'static mut [u16; 23] { unsafe { &mut *&raw mut NOTE } }

struct Pen(usize);
impl Write for Pen {
    fn write_str(&mut self, s: &str) -> core::fmt::Result {
        text().get_mut(self.0..self.0 + s.len()).ok_or(core::fmt::Error)?.copy_from_slice(s.as_bytes());
        self.0 += s.len();
        Ok(())
    }
}
fn code(e: ofp::Error) -> u32 { e.kind as u32 | e.line << 8 }

/// Writes the file in TEXT on the card. 0, or the reason and the line above it.
#[unsafe(no_mangle)]
pub extern "C" fn write(len: usize) -> u32 {
    let Some(Ok(t)) = text().get(..len).map(core::str::from_utf8) else { return 3 };
    match ofp::write(t, card()) {
        Ok(o) => { unsafe { (*&raw mut FROM).iter_mut().zip(o).for_each(|(a, b)| *a = b as u8) }; 0 }
        Err(e) => code(e),
    }
}
/// The card as a file in TEXT. Its length, or 2^31 plus the reason.
#[unsafe(no_mangle)]
pub extern "C" fn read() -> u32 {
    let mut pen = Pen(0);
    match ofp::read(card(), &mut pen) { Ok(_) => pen.0 as u32, Err(e) => 1 << 31 | code(e) }
}
/// Four bits, one for each block with the right checksum: XMP header, profile 1, profile 2, EXPO.
#[unsafe(no_mangle)]
pub extern "C" fn check() -> u32 { ofp::check(card()).into() }
/// Repairs from the healthy twin: broken, healed, left, names lost.
#[unsafe(no_mangle)]
pub extern "C" fn heal() -> u32 {
    let r = keyway::heal(card());
    u32::from(r.broken) | u32::from(r.healed) << 4 | u32::from(r.left) << 8 | u32::from(r.names_lost) << 12
}
/// Makes the card anonymous: a new model name, no maker, no serial number.
#[unsafe(no_mangle)]
pub extern "C" fn unbrand(len: usize) -> u32 {
    let Some(n) = text().get(..len) else { return 1 };
    match keyway::unbrand(card(), n) { Ok(()) => 0, Err(e) => 1 + e as u32 }
}
/// What stands in bytes 960 to 991 (`native::State`), and the profile in NOTE.
#[unsafe(no_mangle)]
pub extern "C" fn look() -> u32 {
    let (state, n) = native::look(card());
    let n = n.unwrap_or_default();
    let head = [n.second.into(), n.source as u16, n.speed, n.ticks[0].into(), n.ticks[1].into(), n.ticks[2].into(), n.ticks[3].into(), n.vdd_mv, n.vddq_mv,
        n.date[0].into(), n.date[1].into(), n.date[2].into()];
    note().iter_mut().zip(head.into_iter().chain(n.by.map(u16::from))).for_each(|(to, from)| *to = from);
    state as u32
}
/// Puts the profile of NOTE on the card. 0, or a `native::Refusal`.
#[unsafe(no_mangle)]
pub extern "C" fn put() -> u32 {
    let v = *note();
    let small = |x: u16| u8::try_from(x).unwrap_or(0);
    let date = [v[9], v[10], v[11]].map(|x| u8::try_from(x).unwrap_or(255));
    let mut by = [b' '; native::BY];
    by.iter_mut().zip(&v[12..]).for_each(|(to, &x)| *to = small(x));
    let source = [Source::NotStated, Source::Label, Source::Report, Source::Card, Source::Measured].get(usize::from(v[1])).copied();
    let Some(source) = source else { return Refusal::Value as u32 };
    let n = Native { second: v[0] == 1, source, speed: v[2], ticks: [small(v[3]), small(v[4]), small(v[5]), small(v[6])], vdd_mv: v[7], vddq_mv: v[8], date, by };
    native::put(card(), &n).map_or_else(|e| e as u32, |()| 0)
}
#[unsafe(no_mangle)]
pub extern "C" fn remove() -> u32 { native::remove(card()).into() }

/// What spdr reads in the public half: one line `name|value` each, in TEXT. Its length.
#[unsafe(no_mangle)]
pub extern "C" fn facts() -> usize {
    let mut w = Pen(0);
    if let Ok(m) = spdr::decode_manufacturing(card()) {
        let _ = writeln!(w, "part|{}", m.part_number);
        let _ = writeln!(w, "maker|{}", m.module_manufacturer.name.unwrap_or(""));
    }
    if let Ok(i) = spdr::decode_identity_and_base(card()) {
        let chips = u32::from(i.primary_bus_width_bits) * u32::from(i.channels_per_dimm) / u32::from(i.io_width.bits().max(1));
        let gbit = u32::from(i.density_per_die.gigabits()) * u32::from(i.die_count) * chips * u32::from(i.package_ranks_per_channel);
        let _ = writeln!(w, "gb|{}", gbit / 8);
        let _ = writeln!(w, "kind|{}", i.module_type.as_str());
    }
    if let Ok(t) = spdr::decode_timings(card()) { let _ = writeln!(w, "rate|{}", t.base_data_rate_mt_s()); }
    w.0
}
#[cfg(not(test))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { loop {} }
