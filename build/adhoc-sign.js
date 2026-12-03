// electron-builder afterPack hook: give the Mac app a basic (ad-hoc) signature.
// Apple-chip Macs refuse to open apps with no valid signature at all ("is damaged and can't be
// opened"). Packaging changes Electron's files and breaks its original signature, and with no Apple
// Developer certificate electron-builder doesn't re-sign, so we sign it ourselves with "-" (ad-hoc).
// This doesn't replace a real Developer ID: macOS will still ask "are you sure?" the first time.
const { execFileSync } = require("child_process");
const path = require("path");

exports.default = async function (context) {
  if (context.electronPlatformName !== "darwin") return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  console.log("  • ad-hoc signing", app);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", app], { stdio: "inherit" });
  execFileSync("codesign", ["--verify", "--deep", "--strict", app], { stdio: "inherit" });
};
