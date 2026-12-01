# Roadmap

The features still to build, tier by tier, are in [DESIGN-SPEC.md](DESIGN-SPEC.md) §15. This page holds what is
known to be wrong or unfinished in what exists.

## Known bugs

- The artist text is clipped at its left edge in the filter pane and the song list: an artist "Example Quartet" reads
  "xample Quartet", as if the column scrolled sideways. Seen 2026-11-14 on 11 synthetic tracks at a window of 1377 by
  862. Find why the cell scrolls, fix it, and add a test.
- The song list's Year column is cut off at the right edge of the window, seen on the base app on 2026-12-01. Check it
  against the version before the base app before calling it new, then fix it with the artist clipping.
- When a merge's surviving track is itself merged away later, undoing the earlier merge leaves the plays it moved with
  the later survivor.

## Sync and streaming

- **Play counts.** `play_count` and `skip_count` are plain columns, so when two devices play the same track while
  apart, the last write wins and the other device's plays are lost from the count (the plays themselves are kept).
  Count from the `plays` table, or sync the counts as sums.
- **Import speed.** Importing a large `gmbrc` takes about half a minute, most of it in sync's triggers recording
  every row. Batch the import's writes, or record them once at the end.
- **The phone in the background.** The Android app plays in a WebView `<audio>` element, which stops when the screen
  goes off and shows no media controls. It needs a media session and a foreground service.
- **The desktop away from its files.** The desktop plays only files on its own disks. When a file is missing there
  but the server has it, it could stream it from the server.
- **The first scan on the server.** The server's music folders are its own, so a new server starts with none: an
  admin adds `/Storage/Files/Music` under Folders. The NixOS module could take the folders as a setting.

## Code

- Scan a real music folder into a scratch database and record the time taken, the tracks found, the files that could
  not be read, and what the duplicate finder reports. Every run so far used generated tracks.
- Clear library: keep the track history and the merge journal unless asked. Give the confirm dialog two options, one
  to also clear the track history and one to also clear the merge journal, and give `clear_library` the same two. The
  backup is still taken first.
- A filter limit by total playing time or file size is in the old filter format and was never built. Old definitions
  keep the field untouched.
- Decide whether the three live-library tests stay. They read the owner's own library and are skipped everywhere else.
- Take Noto Sans from Halon once Halon ships the font files.

## Design spec

- Remove the clause about reconsidering Rust and Tauri, and replace the Python (mutagen) fallback for tag writing
  with one on TypeScript and Node.
- Decide whether widgets keep CSS Modules for their layout. Halon may be able to carry what is left in `app.css`,
  `PlayerBlock.module.css` and `SongProperties.module.css`.

## Needs X-App or Halon first

- `FacetPane` does not measure its own rows, so `FilterPane` passes a row height with a 28 px fallback.
- `DataTable` gives no rows-per-page for the Page keys, so `SongList` measures a drawn row.
- The `Failure` widget formats errors with `describe_error`, the rest of the app with `describe_call_error`.
- `Tabs` renders a `<nav>`, which adds a navigation landmark inside the page.
- Halon has no single-line text helper and no wrap-anywhere class for text that is not a path.
- Halon has no size rule for `h3`, so a level 3 `Section` title is drawn larger than a level 2 one.

## Website

- Once the clipped columns are fixed, retake the X-Music screenshot on the Projects page of
  x-tech-laboratories.github.io (`public/screenshots/x-music.png`). It shows the clipped names.
