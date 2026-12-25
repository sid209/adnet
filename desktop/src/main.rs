#![windows_subsystem = "windows"]

use std::path::PathBuf;

use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::{Icon, WindowBuilder},
};
use wry::{NewWindowResponse, WebContext, WebViewBuilder, WebViewBuilderExtWindows};

const APP_TITLE: &str = "AdNet - Ads Manager";
const APP_URL: &str = "https://dreamersanddoersdevs.com/adnet/adnet.html";
const ALLOWED_PREFIX: &str = "https://dreamersanddoersdevs.com/adnet/";

fn load_icon() -> Option<Icon> {
    let bytes = include_bytes!("../icon.ico");
    let dir = ico::IconDir::read(std::io::Cursor::new(bytes.as_slice())).ok()?;
    let entry = dir
        .entries()
        .iter()
        .max_by_key(|e| e.width().saturating_mul(e.height()))?;
    let image = entry.decode().ok()?;
    Icon::from_rgba(
        image.rgba_data().to_vec(),
        image.width(),
        image.height(),
    )
    .ok()
}

fn main() {
    let event_loop = EventLoop::new();

    let mut window_builder = WindowBuilder::new()
        .with_title(APP_TITLE)
        .with_inner_size(LogicalSize::new(1360.0, 900.0))
        .with_min_inner_size(LogicalSize::new(900.0, 600.0))
        .with_maximized(true)
        .with_resizable(true);

    if let Some(icon) = load_icon() {
        window_builder = window_builder.with_window_icon(Some(icon));
    }

    let window = window_builder
        .build(&event_loop)
        .expect("failed to create application window");

    // Keep localStorage and the device ID persistent between app launches.
    let data_dir: PathBuf = std::env::var_os("LOCALAPPDATA")
        .map(|p| PathBuf::from(p).join("AdNetDesktop").join("WebView2"))
        .unwrap_or_else(|| std::env::temp_dir().join("AdNetDesktopWebView2"));
    let _ = std::fs::create_dir_all(&data_dir);
    let mut web_context = WebContext::new(Some(data_dir));

    let webview = WebViewBuilder::new_with_web_context(&mut web_context)
        .with_url(APP_URL)
        .with_devtools(false)
        .with_navigation_handler(|url: String| {
            url == APP_URL || url.starts_with(ALLOWED_PREFIX)
        })
        .with_new_window_req_handler(|_url, _features| NewWindowResponse::Deny)
        .with_default_context_menus(false)
        .with_browser_accelerator_keys(false)
        .with_background_color((255, 255, 255, 255))
        .build(&window)
        .expect("failed to create webview");

    event_loop.run(move |event, _, control_flow| {
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent {
            event: WindowEvent::CloseRequested,
            ..
        } = event
        {
            *control_flow = ControlFlow::Exit;
        }
        let _ = &webview;
    });
}
