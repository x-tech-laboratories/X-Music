{
  description = "X-Music — a music player whose library syncs through your own server, which streams it to a browser or a phone";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    x-app.url = "github:x-tech-laboratories/X-App";
  };

  outputs = { self, nixpkgs, flake-utils, x-app }:
    let
      app = import ./app.nix;
    in
    flake-utils.lib.eachDefaultSystem (system:
      let
        pkgs = import nixpkgs { inherit system; };
      in
      {
        packages.default = x-app.lib.package pkgs app;
        packages.desktop = x-app.lib.desktop_package pkgs app;
        devShells.default = x-app.lib.shell pkgs app;
        devShells.android = x-app.lib.android_shell nixpkgs system;
        # The Android shell plus an emulator: `x-music-emulator` starts it, `x-music-emulator-install` builds and runs the app on it.
        devShells.android-emulator = x-app.lib.android_emulator_shell nixpkgs system app;
      }
    ) // {
      nixosModules.default = x-app.lib.module self app;
    };
}
