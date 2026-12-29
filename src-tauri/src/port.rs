//! The serial port of the Keyway board: one question, one answer, and lines that the board sends by itself.
use std::io::{self, ErrorKind, Read, Write};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::Duration;

/// A repair or a whole card takes about 0.3 s. A person who waits longer than this wants to know why.
const PATIENCE: Duration = Duration::from_secs(5);
/// The board says this after its black button, or after its power was away.
const BOOT: &str = r#"{"r":"boot"}"#;

/// The JSON line of an answer, and before it the lines that show the work: every use of the F-RAM, a checksum or a light.
pub type Answer = (String, String);

pub struct Link {
    port: Box<dyn Write + Send>,
    answers: Receiver<Answer>,
    stop: Arc<AtomicBool>,
}

/// The name of the first port with a CP2102, the adapter of the Keyway board. OFP_STUDIO_PORT names another one.
pub fn find() -> Option<String> {
    if let Ok(name) = std::env::var("OFP_STUDIO_PORT") {
        return Some(name);
    }
    let ports = serialport::available_ports().ok()?;
    ports.into_iter().find(|p| matches!(&p.port_type, serialport::SerialPortType::UsbPort(u) if (u.vid, u.pid) == (0x10C4, 0xEA60))).map(|p| p.port_name)
}

/// Sorts the lines of the board. `by_itself` gets the ones that answer no question.
struct Sorter<F> {
    button: bool,
    work: String,
    answers: Sender<Answer>,
    by_itself: F,
}
impl<F: Fn(&str)> Sorter<F> {
    fn line(&mut self, line: &str) {
        // The board began again, perhaps with other cards: a question that waits must end, and the page must hear it.
        // Half an answer can stand before it in the same line.
        if line.ends_with(BOOT) {
            self.button = false;
            self.work.clear();
            (self.by_itself)(BOOT);
            let _ = self.answers.send((String::new(), BOOT.to_owned()));
            return;
        }
        if line.starts_with("~press ") {
            self.button = true;
        }
        // Everything from ~press up to the next JSON line belongs to the blue button.
        if self.button || line.starts_with("~high ") {
            (self.by_itself)(line);
            self.button &= !line.starts_with('{');
        } else if line.starts_with('{') {
            let _ = self.answers.send((std::mem::take(&mut self.work), line.to_owned()));
        } else if line.starts_with('~') && self.work.len() < 65_536 {
            self.work += line;
            self.work.push('\n');
        }
    }
}

/// Windows lets only one read or write at a time into an open port, and doesn't share it fairly. A read that waits for the
/// board can hold up a question for seconds. So this one never waits: it asks how many bytes are here, and reads only those.
/// With none it says 0, and then the loop in `start` sleeps for 5 ms.
struct Quiet(Box<dyn serialport::SerialPort>);
impl Read for Quiet {
    fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
        let n = to.len().min(self.0.bytes_to_read()? as usize);
        if n == 0 { Ok(0) } else { self.0.read(&mut to[..n]) }
    }
}

impl Link {
    pub fn open(name: &str, by_itself: impl Fn(&str) + Send + 'static) -> io::Result<Self> {
        let port = serialport::new(name, 115_200).timeout(Duration::from_millis(50)).open()?;
        Self::start(Quiet(port.try_clone()?), port, by_itself).greet()
    }

    /// A half line can wait in the board from before, or its boot in the cable. The first question may get a wrong answer, so
    /// ask again, but only when the answers that are still on their way are here.
    fn greet(mut self) -> io::Result<Self> {
        for _ in 0..3 {
            if self.ask_for("hello", Duration::from_secs(1)).is_ok_and(|(_, a)| a.starts_with(r#"{"r":"hello""#)) {
                return Ok(self);
            }
            std::thread::sleep(Duration::from_millis(300));
        }
        Err(io::Error::other("nobody answers"))
    }

    fn start(mut from: impl Read + Send + 'static, to: impl Write + Send + 'static, by_itself: impl Fn(&str) + Send + 'static) -> Self {
        let (send, answers) = channel();
        let stop = Arc::new(AtomicBool::new(false));
        let end = stop.clone();
        std::thread::spawn(move || {
            let mut sorter = Sorter { button: false, work: String::new(), answers: send, by_itself };
            let (mut some, mut line) = ([0; 512], Vec::new());
            while !end.load(Relaxed) {
                match from.read(&mut some) {
                    Ok(0) => std::thread::sleep(Duration::from_millis(5)),
                    Ok(n) => {
                        for &b in some.get(..n).unwrap_or(&[]) {
                            if b == b'\n' {
                                sorter.line(String::from_utf8_lossy(&line).trim());
                                line.clear();
                            } else if line.len() < 8192 {
                                line.push(b);
                            }
                        }
                    }
                    Err(e) if matches!(e.kind(), ErrorKind::TimedOut | ErrorKind::Interrupted | ErrorKind::WouldBlock) => {}
                    Err(_) => {
                        // The cable is out.
                        if !end.load(Relaxed) {
                            (sorter.by_itself)("gone");
                        }
                        return;
                    }
                }
            }
        });
        Self { port: Box::new(to), answers, stop }
    }

    pub fn ask(&mut self, line: &str) -> Result<Answer, String> {
        self.ask_for(line, PATIENCE)
    }
    fn ask_for(&mut self, line: &str, patience: Duration) -> Result<Answer, String> {
        if line.len() > 470 || line.bytes().any(|b| !(32..127).contains(&b)) {
            return Err("this line is not for the board".into());
        }
        while self.answers.try_recv().is_ok() {} // an answer that came too late belongs to nobody
        self.port.write_all(format!("{line}\n").as_bytes()).and_then(|()| self.port.flush()).map_err(|e| e.to_string())?;
        let answer = self.answers.recv_timeout(patience).map_err(|_| "it is silent".to_owned())?;
        if answer.1 == BOOT { Err("it was just switched on again".into()) } else { Ok(answer) }
    }
}
impl Drop for Link {
    fn drop(&mut self) {
        self.stop.store(true, Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn sorted(lines: &str) -> (Vec<String>, Vec<String>) {
        let (send, answers) = channel();
        let own = Arc::new(Mutex::new(Vec::new()));
        let to = own.clone();
        let mut s = Sorter { button: false, work: String::new(), answers: send, by_itself: move |l: &str| to.lock().unwrap().push(l.to_owned()) };
        lines.lines().for_each(|l| s.line(l));
        drop(s);
        (answers.iter().map(|(_, a)| a).collect(), Arc::try_unwrap(own).unwrap().into_inner().unwrap())
    }
    #[test]
    fn a_button_is_not_an_answer() {
        let (answers, own) = sorted("~fram r 002000 1024\n{\"r\":\"dump\"}\n~irq 7\n~press heal\n~fram r 002000 1024\n{\"r\":\"heal\"}\n~press check\n~crc 0 1111 1111\n{\"r\":\"check\"}\n{\"r\":\"hello\"}");
        assert_eq!(answers, [r#"{"r":"dump"}"#, r#"{"r":"hello"}"#]);
        assert_eq!(own, ["~press heal", "~fram r 002000 1024", r#"{"r":"heal"}"#, "~press check", "~crc 0 1111 1111", r#"{"r":"check"}"#]);
    }
    #[test]
    fn the_work_comes_with_its_answer() {
        let (send, answers) = channel();
        let mut s = Sorter { button: false, work: String::new(), answers: send, by_itself: |_: &str| {} };
        "~fram r 002000 1024\n~crc 0 1 1\n{\"r\":\"check\"}\n~irq 6\n{\"r\":\"hello\"}".lines().for_each(|l| s.line(l));
        assert_eq!(answers.try_recv().unwrap(), ("~fram r 002000 1024\n~crc 0 1 1\n".into(), r#"{"r":"check"}"#.into()));
        assert_eq!(answers.try_recv().unwrap(), ("~irq 6\n".into(), r#"{"r":"hello"}"#.into()));
    }
    #[test]
    fn a_high_voltage_is_heard_at_once() {
        assert_eq!(sorted("~high 2600\n{\"r\":\"heal\"}"), (vec![r#"{"r":"heal"}"#.into()], vec!["~high 2600".into()]));
    }
    #[test]
    fn a_boot_is_heard_once_and_ends_the_question() {
        assert_eq!(sorted("{\"r\":\"boot\"}"), (vec![BOOT.into()], vec![BOOT.into()]));
        // half an answer before it, and work that nobody will finish
        assert_eq!(sorted("~fram r 002000 1024\n{\"r\":\"dump\",\"hex\":\"00{\"r\":\"boot\"}\n{\"r\":\"hello\"}"), (vec![BOOT.into(), r#"{"r":"hello"}"#.into()], vec![BOOT.into()]));
        // in the middle of the blue button: the next answer isn't the button's
        assert_eq!(sorted("~press heal\n{\"r\":\"boot\"}\n{\"r\":\"hello\"}"), (vec![BOOT.into(), r#"{"r":"hello"}"#.into()], vec!["~press heal".into(), BOOT.into()]));
    }

    /// A board inside the test. It answers `hello`, and starts again at `reset`.
    struct Cable(Receiver<Vec<u8>>);
    impl Read for Cable {
        fn read(&mut self, to: &mut [u8]) -> io::Result<usize> {
            let some = self.0.recv_timeout(Duration::from_millis(5)).map_err(|_| ErrorKind::TimedOut)?;
            to[..some.len()].copy_from_slice(&some);
            Ok(some.len())
        }
    }
    struct Chip(Sender<Vec<u8>>);
    impl Write for Chip {
        fn write(&mut self, line: &[u8]) -> io::Result<usize> {
            let answer = match line { b"hello\n" => "{\"r\":\"hello\"}\n", b"reset\n" => "{\"r\":\"boot\"}\n", _ => "" };
            self.0.send(answer.into()).map_err(io::Error::other)?;
            Ok(line.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    #[test]
    fn a_boot_that_waits_in_the_cable_does_no_harm() {
        let heard = Arc::new(Mutex::new(Vec::new()));
        let to = heard.clone();
        let (send, from) = channel();
        send.send(b"\xff{\"r\":\"boot\"}\n".to_vec()).unwrap();
        let mut link = Link::start(Cable(from), Chip(send), move |l: &str| to.lock().unwrap().push(l.to_owned())).greet().unwrap();
        assert_eq!(link.ask("hello").unwrap().1, r#"{"r":"hello"}"#);
        assert_eq!(link.ask("reset").unwrap_err(), "it was just switched on again");
        assert_eq!(link.ask("hello").unwrap().1, r#"{"r":"hello"}"#);
        assert_eq!(*heard.lock().unwrap(), [BOOT, BOOT]);
    }
    /// With a board: OFP_STUDIO_PORT=COMx cargo test -- --ignored
    #[test]
    #[ignore = "needs a board, or the emulated one"]
    fn a_real_board() {
        let heard = Arc::new(Mutex::new(Vec::new()));
        let to = heard.clone();
        let name = find().expect("a port");
        {
            let mut link = Link::open(&name, move |l: &str| to.lock().unwrap().push(l.to_owned())).unwrap();
            for _ in 0..20 {
                let card = link.ask("dump 8").unwrap().1;
                assert!(card.starts_with(r#"{"r":"dump""#) && card.len() > 2048, "{card}");
            }
            assert!(link.ask("poke 850 00").unwrap().1.contains("poke"));
            assert!(link.ask("heal").unwrap().1.contains(r#""healed":8"#));
            assert!(link.ask("nonsense").unwrap().1.contains("err"));
            assert!(link.ask("a\nb").is_err());
        }
        std::thread::sleep(Duration::from_millis(200)); // the first one lets go of the port
        assert!(Link::open(&name, |_| {}).unwrap().ask("hello").is_ok());
        assert!(heard.lock().unwrap().is_empty());
    }
}
