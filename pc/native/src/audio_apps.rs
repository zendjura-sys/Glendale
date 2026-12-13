// Перелік WASAPI на робочому потоці libuv. Шляхи програм не виходять з нативного ядра.
use napi::{bindgen_prelude::AsyncTask, Env, Result, Task};
use napi_derive::napi;

#[napi(object)]
pub struct AudioApp {
    pub pid: u32,
    pub name: String,
    pub started: String,
}

pub struct ListAudioApps;

#[napi]
pub fn audio_apps() -> AsyncTask<ListAudioApps> {
    AsyncTask::new(ListAudioApps)
}

impl Task for ListAudioApps {
    type Output = Vec<AudioApp>;
    type JsValue = Vec<AudioApp>;

    fn compute(&mut self) -> Result<Self::Output> {
        #[cfg(windows)]
        return win::list().map_err(|e| napi::Error::from_reason(e.to_string()));
        #[cfg(not(windows))]
        Ok(Vec::new())
    }

    fn resolve(&mut self, _: Env, output: Self::Output) -> Result<Self::JsValue> {
        Ok(output)
    }
}

#[cfg(windows)]
mod win {
    use super::AudioApp;
    use std::collections::BTreeMap;
    use windows::{
        core::{Interface, Result, PWSTR},
        Win32::{
            Foundation::{CloseHandle, FILETIME},
            Media::Audio::*,
            System::{Com::*, Threading::*},
        },
    };

    // PID може перевикористовуватись. Перевіряємо також час створення процесу.
    pub fn process(pid: u32) -> Option<AudioApp> {
        let mut path = [0u16; 1024];
        let mut len = path.len() as u32;
        let mut start = FILETIME::default();
        unsafe {
            let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
            let name = QueryFullProcessImageNameW(h, PROCESS_NAME_FORMAT(0), PWSTR(path.as_mut_ptr()), &mut len);
            let times = GetProcessTimes(h, &mut start, &mut FILETIME::default(), &mut FILETIME::default(), &mut FILETIME::default());
            let _ = CloseHandle(h);
            name.ok()?;
            times.ok()?;
        }
        let path = String::from_utf16_lossy(&path[..len as usize]);
        Some(AudioApp {
            pid,
            name: path.rsplit('\\').next()?.to_owned(),
            started: format!("{:08x}{:08x}", start.dwHighDateTime, start.dwLowDateTime),
        })
    }

    fn active_pid(sessions: &IAudioSessionEnumerator, i: i32) -> Result<Option<u32>> {
        unsafe {
            let session = sessions.GetSession(i)?;
            if session.GetState()? != AudioSessionStateActive {
                return Ok(None);
            }
            Ok(Some(session.cast::<IAudioSessionControl2>()?.GetProcessId()?))
        }
    }

    fn enumerate() -> Result<Vec<AudioApp>> {
        let mut apps = BTreeMap::new();
        unsafe {
            let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
            let outputs = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
            for i in 0..outputs.GetCount()? {
                // Пристрій може зникнути під час обходу, наприклад Bluetooth-гарнітура.
                let Ok(device) = outputs.Item(i) else { continue };
                let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
                let Ok(sessions) = manager.GetSessionEnumerator() else { continue };
                for j in 0..sessions.GetCount().unwrap_or(0) {
                    let Ok(Some(pid)) = active_pid(&sessions, j) else { continue };
                    if pid > 0 && !apps.contains_key(&pid) {
                        if let Some(app) = process(pid) {
                            apps.insert(pid, app);
                        }
                    }
                }
            }
        }
        Ok(apps.into_values().collect())
    }

    pub fn list() -> Result<Vec<AudioApp>> {
        unsafe {
            CoInitializeEx(None, COINIT_MULTITHREADED).ok()?;
            let result = enumerate();
            CoUninitialize();
            result
        }
    }
}

#[napi]
pub fn audio_app_alive(pid: u32, started: String) -> bool {
    #[cfg(windows)]
    return win::process(pid).is_some_and(|p| p.started == started);
    #[cfg(not(windows))]
    {
        let _ = (pid, started);
        false
    }
}
