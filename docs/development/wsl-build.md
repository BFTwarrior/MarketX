# Building Market X in WSL

Keep source and build work inside the WSL checkout. This guide covers the Windows x64 NSIS installer; the repository currently configures the Tauri bundle target as `nsis`.

## Windows installer from Linux

Tauri v2 documents cross-compiling a Windows MSVC app on Linux and bundling it with NSIS. The route is available, but Tauri says it is less tested than a Windows build and recommends it only when a Windows VM or CI is not suitable. Linux builds produce NSIS installers, not MSI packages; WiX/MSI requires Windows. Cross-build signing needs an external signing tool.

Install the Ubuntu system tools:

```bash
sudo apt update
sudo apt install nsis llvm lld clang
```

Use Rust 1.89 or newer: the workspace declares Rust 1.85 as its minimum, while the pinned `cargo-xwin` 0.24.2 release requires Rust 1.89. Add the 64-bit MSVC target and install that runner:

```bash
rustup target add x86_64-pc-windows-msvc
cargo install --locked cargo-xwin --version 0.24.2
```

`cargo-xwin` fetches the Windows SDK and MSVC runtime on first use, so the build needs network access. Version 0.24.2 defaults to fetching x86_64 and aarch64 assets; set `XWIN_ARCH=x86_64` to fetch only the architecture used by this installer. Its cache can be relocated with `XWIN_CACHE_DIR`. Keep Rust and cargo-xwin versions pinned in the build environment for repeatable releases.

From the repository root, build with the existing frontend Tauri script:

```bash
XWIN_ARCH=x86_64 npm --prefix frontend run tauri -- build --runner cargo-xwin --target x86_64-pc-windows-msvc
```

The frontend package pins Tauri CLI 2.13.0, and `frontend/src-tauri/tauri.conf.json` selects NSIS. The installer is emitted under the target-specific `release/bundle/nsis` directory beneath Cargo's `target` directory.

## Linux Tauri development

The Windows cross-build toolchain above is separate from running the Linux Tauri app in WSL. Linux `tauri dev` requires Tauri's host libraries, including WebKitGTK 4.1, GTK build tools, OpenSSL, and the app-indicator and SVG libraries. On Ubuntu, install the official prerequisite set:

```bash
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

These Linux desktop libraries are for Linux development and do not replace the Windows MSVC target, cargo-xwin, LLVM/LLD, or NSIS used to build the Windows installer.

## References

- [Tauri v2 Windows installer and Linux cross-compilation](https://v2.tauri.app/distribute/windows-installer/)
- [Tauri v2 Linux prerequisites](https://v2.tauri.app/start/prerequisites/)
- [cargo-xwin 0.24.2 README and XWIN_ARCH option](https://github.com/rust-cross/cargo-xwin/blob/v0.24.2/README.md)
- [cargo-xwin 0.24.2 Rust version requirement](https://github.com/rust-cross/cargo-xwin/blob/v0.24.2/Cargo.toml)
