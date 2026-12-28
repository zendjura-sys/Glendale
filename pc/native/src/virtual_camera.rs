//! The sender sleeps to pace frames. Keep the DLL and its opaque handle on one
//! worker and allow only one queued frame, even when the consumer stalls.
use libloading::Library;
use napi::bindgen_prelude::{Buffer, Error, Result};
use napi_derive::napi;
use std::ffi::c_void;
use std::sync::{mpsc, Mutex};
use std::thread;

const PIXELS: usize = 1280 * 720;
struct Sender {
    frames: mpsc::SyncSender<Vec<u8>>,
    worker: thread::JoinHandle<()>,
}
static CAMERA: Mutex<Option<Sender>> = Mutex::new(None);

fn run(
    path: String,
    ready: mpsc::Sender<()>,
    frames: mpsc::Receiver<Vec<u8>>,
) -> std::result::Result<(), libloading::Error> {
    type Camera = *mut c_void;
    // ABI of the bundled x64 softcam v1.8.1. Main supplies the absolute path.
    // Resolve all symbols before creating a handle and unload only after delete.
    unsafe {
        let library = Library::new(path)?;
        let create = library.get::<extern "C" fn(i32, i32, f32) -> Camera>(b"scCreateCamera")?;
        let send = library.get::<extern "C" fn(Camera, *const u8)>(b"scSendFrame")?;
        let delete = library.get::<extern "C" fn(Camera)>(b"scDeleteCamera")?;
        let camera = create(1280, 720, 30.0);
        if camera.is_null() {
            return Ok(());
        }
        let mut bgr = vec![0u8; PIXELS * 3];
        if ready.send(()).is_ok() {
            for rgba in frames {
                for (src, dst) in rgba.chunks_exact(4).zip(bgr.chunks_exact_mut(3)) {
                    dst.copy_from_slice(&[src[2], src[1], src[0]]);
                }
                send(camera, bgr.as_ptr());
            }
        }
        delete(camera);
    }
    Ok(())
}

#[napi]
pub fn camera_start(path: String) -> Result<()> {
    let mut state = CAMERA.lock().unwrap();
    if state.is_some() {
        return Err(Error::from_reason("Camera busy"));
    }
    let (tx, rx) = mpsc::sync_channel(1);
    let (ready, status) = mpsc::channel();
    let worker = thread::Builder::new().spawn(move || {
        let _ = run(path, ready, rx);
    })?;
    status.recv_timeout(std::time::Duration::from_secs(3))
        .map_err(|_| Error::from_reason("Camera unavailable"))?;
    *state = Some(Sender { frames: tx, worker });
    Ok(())
}

#[napi]
pub fn camera_frame(frame: Buffer) -> Result<()> {
    if frame.len() != PIXELS * 4 {
        return Err(Error::from_reason("Invalid RGBA frame"));
    }
    let state = CAMERA.lock().unwrap();
    let sender = state.as_ref().ok_or_else(|| Error::from_reason("Camera stopped"))?;
    if let Err(mpsc::TrySendError::Disconnected(_)) = sender.frames.try_send(frame.to_vec()) {
        return Err(Error::from_reason("Camera disconnected"));
    }
    Ok(())
}

#[napi]
pub fn camera_stop() {
    let mut state = CAMERA.lock().unwrap();
    if let Some(sender) = state.take() {
        drop(sender.frames);
        let _ = sender.worker.join();
    }
}
