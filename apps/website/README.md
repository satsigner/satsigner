# Satsigner Website

Static marketing website for [satsigner.com](https://satsigner.com), deployed on Netlify. Built with plain HTML, CSS, and JavaScript (no build step and excluded from ultracite).

## Local preview

Serve the directory with any static HTTP server:

```bash
python3 -m http.server 8080 --directory apps/website
```

Then open `http://localhost:8080`.

## Structure

- `index.html`, `styles.css`, `script.js` — main landing page
- `bug-bounty/`, `privacy-policy/`, `reviews/`, `support/`, `terms/` — standalone pages
- `studio/` — interactive UI mockups and screenshot/distribution export tools
- `release/` — App Store, TestFlight, and Google Play release copy
