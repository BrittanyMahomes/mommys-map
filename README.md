# mommys-map

![mommy](assets/mommy.png)

Interactive map of Leonida (GTA VI): every location, easy to find.

**Live:** https://brittanymahomes.github.io/mommys-map/

- Smooth WebGL map (MapLibre) on the full-resolution poster
- Color-coded markers with a legend, names when you zoom in
- Search that keeps what you typed, with highlighted matches and recent places
- Collectible tracking with "next nearest" and progress per set
- Works offline after the first visit; installable on phones

## Editing

The app is React + TypeScript in `app/`. To change it:

```
cd app
npm install
npm run dev      # local preview
npm run build    # writes the site into ../docs
```

GitHub Pages serves the `docs/` folder.

Made by Brittany Mahomes
