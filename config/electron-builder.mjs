// The desktop app's AppImage and Flatpak bundle, from X-App's preset.

import { electron_builder_config } from "@x-tech-laboratories/x-app/config/electron_builder";

export default electron_builder_config({
  id: "x-music",
  name: "X-Music",
  app_id: "com.xtechlaboratories.xmusic",
  comment: "A music player with a real library engine",
  categories: ["AudioVideo", "Audio", "Player"],
});
