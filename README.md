# Yoav’s Corner

Source for [yoavmorami.com](https://yoavmorami.com), Yoav Morami’s personal site. A Node script turns Markdown and Sass into a static site. The deployed pages need no CMS or database.

## Run locally

Use Node.js 22 or later with npm. The preview command below uses Python 3.

```sh
npm ci
npm run build
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

Open [localhost:8080](http://localhost:8080/). After editing the source, run `npm run build` again and refresh the page. Start with an empty `dist/` when removing or renaming pages so old files don't remain in the output.

## Where to edit

| File or folder | Purpose |
| --- | --- |
| [config.js](config.js) | Sidebar, navigation, contact links and canonical domain |
| [content/pages](content/pages) | About, Contact and standalone pages |
| [content/posts](content/posts) | Articles with dates, slugs, tags and summaries |
| [static](static) | Portrait and article media copied to the site root |
| [src/layout.scss](src/layout.scss) | Theme, responsive layout and component imports |
| [build.mjs](build.mjs) | HTML templates, post lists, archives, RSS and sitemap |

## Add a portfolio page

1. Create `content/pages/portfolio.md` with the example below. Replace the example with your own projects.
2. Add `{ label: 'Portfolio', path: '/pages/portfolio' },` to the `menu` array in `config.js`.
3. Rebuild and visit [the local portfolio](http://localhost:8080/pages/portfolio/).

```markdown
---
title: Portfolio
template: page
---

## Polishapp

[Read the project journal](/posts/the-chronicles-of-polishapp/)
```

For each case study, explain the problem, what you personally did and how you measured the outcome. Keep client data and unpublished material out of public commits. Anything under `static/` ships with the site.

## Publishing

ChatGPT Sites hosts the live website. GitHub changes require a separate deployment. Build from a clean checkout and serve the contents of `dist/` at the domain root. Keep existing article slugs to preserve incoming links.

The design is adapted from Gatsby Starter Lumen. See [LICENSE](LICENSE) for the original theme license.

## Compare a release

Keep https://yoavmorami.com as the canonical origin. Both HTTPS hosts should
reach the same pages. Check the final URL and content on both after release.
Domain mappings and redirects are managed separately from this static build.

Set `SITES_ROOT` to the absolute path of a separate Sites checkout. From the reviewed GitHub checkout, run

```sh
node scripts/check-sync.mjs . "$SITES_ROOT" --source-only
```

This read-only check compares the build script, configuration, package files,
content, theme and static assets. It excludes hosting settings and repository
administration files. Update the input list if the build gains new inputs.
Investigate any differences before copying files. After applying reviewed
changes, use fresh directories without prior dist output and run

```sh
npm ci && npm run build &&
  (cd "$SITES_ROOT" && npm ci && npm run build) &&
  node scripts/check-sync.mjs . "$SITES_ROOT"
```

The final check requires identical source and output paths and bytes, and
checks canonical, Open Graph, sitemap and feed URLs. A nonzero exit blocks
release. The check has no publishing or Git write access requirements.
Run the comparison tests with `node --test scripts/check-sync.test.mjs`.
