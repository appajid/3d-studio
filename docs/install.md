# Install 3D Studio v0.8.0-rc1

Download the file for your computer from the [release page](https://github.com/appajid/3d-studio/releases/tag/v0.8.0-rc1). The apps are not signed with a paid developer certificate, so your computer will warn you the first time. Only continue if you downloaded the file from that page.

## Mac

1. Choose **macOS-arm64** for Apple Silicon (M1 or newer) or **macOS-x64** for Intel. The Apple menu → **About This Mac** shows which you have.
2. Double-click the ZIP and move **3D Studio** to Applications.
3. Open it. When macOS blocks it, go to **System Settings → Privacy & Security**, scroll down and choose **Open Anyway**. [Apple's guide](https://support.apple.com/en-us/102445)

## Windows

1. Right-click the ZIP, choose **Extract All**, and open the new folder.
2. Double-click **3D Studio.exe**. If Windows shows a blue warning, choose **More info → Run anyway**.

Keep all the files in the folder together.

## Linux (tested on Ubuntu 24.04)

```sh
sudo apt-get install libopengl0 libglu1-mesa libwebkit2gtk-4.1-0
tar -xzf 3D-Studio-v0.8.0-rc1-Linux-x64.tar.gz
sudo chown root:root 3d-studio/chrome-sandbox
sudo chmod 4755 3d-studio/chrome-sandbox
./3d-studio/3d-studio
```

Keep the folder somewhere without spaces in its path.

## First steps

1. Choose **Beginner**, **Intermediate** or **Advanced**.
2. Open **AI Studio** and try **Box with a lid**, or build a shape in **Design Studio**.
3. In **Print Studio**, choose your printer. The first time, the app downloads and checks its printing engine (about 200 MB, or 365 MB on a Mac). After that, printing setup works offline.

Resin printers, the Prusa MK4S MMU3 and the Prusa XL also need the official PrusaSlicer 2.9.7, on Mac or Windows.

## Check a download (optional)

Put `SHA256SUMS.txt` beside the file. On a Mac run `shasum -a 256 -c SHA256SUMS.txt --ignore-missing`; on Linux run `sha256sum -c SHA256SUMS.txt --ignore-missing`. In Windows PowerShell, run `Get-FileHash` on the file and compare the result with the list.
