//! SPS985 NMEA on the Windows build.
//! Wi-Fi/Ethernet is a TCP socket. Bluetooth and USB are a COM port.
//! Lines are handed to the page. If the receiver is missing, the loop keeps trying
//! and the page keeps using the PC's own location.

use std::io::{BufRead, BufReader, ErrorKind};
use std::net::{TcpStream, ToSocketAddrs};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use tauri::{AppHandle, Manager};

struct Reader {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for Reader {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

static READER: Mutex<Option<Reader>> = Mutex::new(None);

#[tauri::command]
pub fn trimble_connect(app: AppHandle, enabled: bool, mode: String, host: String, port: u16, com: String, baud: u32) {
    let mut slot = READER.lock().unwrap_or_else(|poison| poison.into_inner());
    *slot = None;
    if !enabled {
        return;
    }
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    let thread = thread::spawn(move || run(app, flag, mode, host, port, com, baud));
    *slot = Some(Reader { stop, thread: Some(thread) });
}

fn run(app: AppHandle, stop: Arc<AtomicBool>, mode: String, host: String, port: u16, com: String, baud: u32) {
    while !stop.load(Ordering::Relaxed) {
        let opened = if mode == "serial" {
            open_serial(&com, baud)
        } else {
            open_tcp(&host, port)
        };
        match opened {
            Some(reader) => read_lines(&app, &stop, reader),
            None => thread::sleep(Duration::from_secs(2)),
        }
    }
}

fn open_tcp(host: &str, port: u16) -> Option<Box<dyn BufRead + Send>> {
    let address = format!("{host}:{port}").to_socket_addrs().ok()?.next()?;
    let stream = TcpStream::connect_timeout(&address, Duration::from_secs(4)).ok()?;
    stream.set_read_timeout(Some(Duration::from_secs(2))).ok()?;
    Some(Box::new(BufReader::new(stream)))
}

fn open_serial(com: &str, baud: u32) -> Option<Box<dyn BufRead + Send>> {
    let port = serialport::new(com, baud.max(1200))
        .timeout(Duration::from_secs(2))
        .open()
        .ok()?;
    Some(Box::new(BufReader::new(port)))
}

fn read_lines(app: &AppHandle, stop: &AtomicBool, mut reader: Box<dyn BufRead + Send>) {
    let mut line = String::new();
    while !stop.load(Ordering::Relaxed) {
        line.clear();
        match reader.read_line(&mut line) {
            Ok(0) => return,
            Ok(_) => push_line(app, line.trim()),
            Err(error) if error.kind() == ErrorKind::TimedOut || error.kind() == ErrorKind::WouldBlock => {}
            Err(_) => return,
        }
    }
}

fn push_line(app: &AppHandle, line: &str) {
    if line.is_empty() {
        return;
    }
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let payload = serde_json::to_string(line).unwrap_or_else(|_| "\"\"".to_string());
    let script = format!("window.dispatchEvent(new CustomEvent('ffh-nmea',{{detail:{payload}}}))");
    let _ = window.eval(script);
}
