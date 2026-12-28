# Vaultlands

Draw your [Obsidian](https://obsidian.md) vault as an old fantasy map. Folders become realms, notes become towns and links become roads.

![A vault with 259 notes drawn as a map of nine realms](images/map.png)

The land comes from your own notes, so the map is worth reading:

- **Castles** stand where the most linked note of each folder is. Smaller towns have fewer links.
- **Roads** follow links. The more two folders link to each other, the closer they lie. Mountains rise between neighbours that hardly link.
- **Islands** are folders that no other folder links to.
- **Ruins** are notes you have not touched for a year. Press the ruin button to visit one at random.
- **Huts** are notes without any links yet.
- **Flags** fly over notes you edited in the last week.

The same vault always gives the same land. New notes settle in as you write them.

## Use it

1. Click the map icon in the ribbon, or run **Open vault map** from the command palette.
2. Scroll or pinch to zoom, and drag to move. Town names appear as you come closer.
3. Point at a town to see the note and its links. Click it to open the note. On a phone, tap once to see the note.
4. Use the search button to find a note on the map.
5. Use the save button to put a picture of the map in your vault.

To draw one folder on its own, right-click the folder and choose **Open as map**.

![A town with its roads](images/town.png)

## Free and Pro

| | Free | Pro |
| --- | --- | --- |
| Explore the whole vault or one folder | Yes | Yes |
| Try all four styles on screen | Yes | Yes |
| Save a picture, 2400 pixels wide, in the parchment style | Yes | Yes |
| Save the copperplate, midnight and verdant styles | | Yes |
| Print files at 300 dots per inch: A4, A3, A2, Letter, Tabloid, 18 × 24 inches, as PDF or PNG | | Yes |
| Your own title on the map, and no credit line | | Yes |

**Some features need a payment.** Vaultlands Pro is a single payment of $6. The [Vaultlands page](https://vaultlands.jsonic.io/#pro) shows how to buy it. You download a small file with an unlock code and paste the code into the plugin's settings. The code works on all your devices. If you lose it, [this is how to get it back](https://vaultlands.jsonic.io/#lost).

![The midnight style](images/midnight.png)

## Privacy

- Vaultlands makes no network requests and collects nothing. The unlock code is checked on your device.
- It reads the names, folders, dates and links of your notes. It does not read what you wrote in them.
- It writes to your vault only when you save a map, and keeps its settings in its own plugin folder.
- The **Get Pro** and **Show your map** buttons open a web page in your browser, and only when you press them.

## Settings

Choose the style, how long it takes a note to become a ruin, how recent an edit must be to fly a flag, whether to hide the numbers in names such as "01 Projects", and which folders to leave out.

## Install

Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Mot699/vaultlands/releases/latest), put them in `.obsidian/plugins/vaultlands/` in your vault, and turn the plugin on under **Settings → Community plugins**.

## Show your map

The plugin cannot tell us whether anybody uses it. If you made a map you like, or something looks wrong, [open an issue](https://github.com/Mot699/vaultlands/issues). Pictures are welcome. Check first that the note names in the picture are ones you want to share.

## Build

```
npm ci
npm run build
```

`npm test` runs the plugin inside a real copy of Obsidian on Linux. A workflow does a shorter check on Windows and macOS. Set `OBSIDIAN` to the path of the app, and `VAULTLANDS_CODE` to an unlock code for the Pro checks.

## Credits and license

The code is under the [MIT license](LICENSE). It was written with an AI coding assistant. The lettering is IM Fell English by Igino Marini, under the [SIL Open Font License](fonts/OFL.txt).

Vaultlands is made by Spark Farm. It is not made or endorsed by Obsidian.
