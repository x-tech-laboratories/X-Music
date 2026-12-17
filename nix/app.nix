# X-Music as X-App's Nix lib builds it; the flake and shell.nix both read it.
{
  name = "x-music";
  display_name = "X-Music";
  env_prefix = "X_MUSIC";
  src = ../.;
  description = "A music player with gmusicbrowser's data model, whose library syncs through your own server, which streams it to a browser or a phone";
  module_description = "a music library that its devices sync with, streaming the server's own music folders to a browser or a phone";
  desktop_comment = "A music player with a real library engine";
  desktop_categories = [ "AudioVideo" "Audio" "Player" ];
  port = 7800;
  # The daemon's libp2p sync port, TCP and UDP, which the module's syncPort defaults to and openFirewall opens.
  sync_port = 27801;
  database_file = "library.db";
  sync_example = "https://music.example.org/api/";
  # The hosts' own work, which the server runs too: scanning, covers and the stream.
  sources = [ "src/services" ];
  # The desktop's daemon plays through mpv.
  desktop_path = pkgs: [ pkgs.mpv ];
}
