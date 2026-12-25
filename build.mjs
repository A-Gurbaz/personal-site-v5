import fs from 'node:fs';
import path from 'node:path';
import * as sass from 'sass';
import MarkdownIt from 'markdown-it';
import YAML from 'yaml';
import config from './config.js';
import icons from './src/icons.json' with { type:'json' };

const {author, menu, url, title: siteName, subtitle} = config;
const md = new MarkdownIt({linkify:true, typographer:true});
const esc = md.utils.escapeHtml;
const slug = text => text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu,'').trim().replace(/\s+/g,'-');
const normalize = route => route === '/' ? '/' : route.replace(/\/$/,'')+'/';
const ext = 'rel="noopener noreferrer" target="_blank"';
const dates = (date, short=false) => new Date(date).toLocaleDateString('en-US',{timeZone:'UTC',year:'numeric',month:short?'short':'long',day:short?'numeric':undefined});
const routes = [];
const out = 'dist';
fs.mkdirSync(out, {recursive:true});
fs.cpSync('static',out,{recursive:true});
const css = sass.compile('src/layout.scss',{style:'compressed',silenceDeprecations:['import','global-builtin','color-functions','slash-div']}).css;
fs.writeFileSync(out+'/site.css', css);

md.renderer.rules.heading_open = (tokens,i) => {
  const name = tokens[i+1].content, id = esc(slug(name));
  return `<${tokens[i].tag} id="${id}"><a class="heading-link" aria-label="Link to ${esc(name)}" href="#${id}">#</a>`;
};
md.renderer.rules.link_open = (tokens,i,opts,env,self) => {
  if (/^https?:/.test(tokens[i].attrGet('href'))) {
    tokens[i].attrSet('target','_blank');
    tokens[i].attrSet('rel','noopener noreferrer');
  }
  return self.renderToken(tokens,i,opts);
};
const image = md.renderer.rules.image;
md.renderer.rules.image = (tokens,i,...args) => {
  tokens[i].attrSet('loading','lazy');
  const src = esc(tokens[i].attrGet('src'));
  return `<a href="${src}" ${ext}>${image(tokens,i,...args)}</a>`;
};

function readContent(dir) {
  return fs.readdirSync('content/'+dir).filter(name=>name.endsWith('.md')).map(name=>{
    const data=fs.readFileSync('content/'+dir+'/'+name,'utf8').replaceAll('\r\n','\n');
    const [,header,body]=data.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    const meta=YAML.parse(header);
    const key=meta.slug || path.basename(name,'.md');
    if(!/^[\w-]+$/.test(key)) throw Error('Invalid path '+key);
    const route=`/${dir}/${key}/`;
    return {...meta,route,html:md.render(body)};
  }).filter(p=>!p.draft);
}
const posts=readContent('posts').sort((a,b)=>b.date.localeCompare(a.date));
const pages=readContent('pages');

function publish(route,title,body,{description=subtitle,socialImage,post=false}={}) {
  const label=esc(title ? title+' - '+siteName : siteName);
  const photo=esc(url+(socialImage||author.photo));
  const file=route==='/404.html' ? 'dist/404.html' : path.join(out,route,'index.html');
  if(route!=='/404.html') routes.push(route);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${label}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:site_name" content="${esc(siteName)}">
<meta property="og:url" content="${url+route}">
<meta property="og:title" content="${label}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="${post?'article':'website'}">
<meta property="og:image" content="${photo}">
<meta name="twitter:card" content="summary">
<meta name="twitter:image" content="${photo}">
<link rel="canonical" href="${url+route}">
<link rel="alternate" type="application/rss+xml" title="${esc(siteName)}" href="${url}/rss.xml">
<link rel="icon" href="${author.photo}">
<link rel="stylesheet" href="/site.css">
</head><body><div class="layout${post?'':' columns'}">${body}</div></body></html>`);
}
const contacts={
  email:['Email','mailto:'],
  twitter:['Twitter','https://www.twitter.com/'],
  github:['GitHub','https://github.com/'],
  linkedin:['LinkedIn','https://www.linkedin.com/in/']
};
const social=Object.entries(contacts).map(([key,[name,base]])=>{
  if(!author.contacts[key]) return '';
  const icon=icons[key];
  return `<li class="contacts__list-item"><a class="contacts__list-item-link" ${key==='email'?'':ext} href="${base+esc(author.contacts[key])}" aria-label="${name}" title="${name}"><svg class="icon" aria-hidden="true" viewBox="${icon.viewBox}"><path d="${icon.path}"/></svg></a></li>`;
}).join('');

function sidebar(route){
  const h=route==='/'?'h1':'h2';
  const links = menu.map(item=>{
    const href=normalize(item.path), active=route===href;
    return `<li class="menu__list-item"><a class="menu__list-item-link${active?' menu__list-item-link--active':''}" href="${href}"${active?' aria-current="page"':''}>${esc(item.label)}</a></li>`;
  }).join('');
  return `<aside class="sidebar"><div class="sidebar__inner">
    <div class="author"><a href="/"><img src="${author.photo}" width="75" height="75" class="author__photo" alt="${esc(author.name)}"></a>
    <${h} class="author__title"><a class="author__title-link" href="/">${esc(author.name)}</a></${h}>
    <p class="author__subtitle">${esc(author.bio)}</p></div>
    <nav class="menu"><ul class="menu__list">${links}</ul></nav>
    <div class="contacts"><ul class="contacts__list">${social}</ul></div>
    <div class="copyright">${esc(config.copyright)}</div></div></aside>`;
}
function page(route,title,content,meta) {
  publish(route,title,sidebar(route)+`<main class="page"><div class="page__inner">
    ${title?'<h1 class="page__title">'+esc(title)+'</h1>':''}
    <div class="page__body">${content}</div></div></main>`,meta);
}
function feed(items) {
  return '<div class="feed">'+items.map(p=>`<article class="feed__item">
    <div class="feed__item-meta"><time datetime="${p.date}" class="feed__item-meta-time">${dates(p.date)}</time><span class="feed__item-meta-divider"></span><a class="feed__item-meta-category-link" href="/category/${slug(p.category)}/">${esc(p.category)}</a></div>
    <h2 class="feed__item-title"><a class="feed__item-title-link" href="${p.route}">${esc(p.title)}</a></h2>
    <p class="feed__item-description">${esc(p.description)}</p>
    <a class="feed__item-readmore" aria-label="Read ${esc(p.title)}" href="${p.route}">Read</a></article>`).join('')+'</div>';
}

page('/','',feed(posts));
for (const p of pages) page(p.route,p.title,p.html,p);
for (const p of posts) {
  const tags=p.tags.map(t=>`<li class="tags__list-item"><a class="tags__list-item-link" href="/tag/${slug(t)}/">${esc(t)}</a></li>`).join('');
  publish(p.route,p.title,`<main class="post"><a class="post__home-button" href="/">Home</a>
    <article class="content"><h1 class="content__title">${esc(p.title)}</h1>
    <div class="content__body">${p.html}</div></article>
    <footer class="post__footer">
    <p class="meta__date">Published <time datetime="${p.date}">${dates(p.date,true)}</time></p>
    <div class="tags"><ul class="tags__list">${tags}</ul></div>
    <div class="post-author"><p class="post-author__bio">${esc(author.bio)}
    <a class="post-author__bio-twitter" href="${contacts.linkedin[1]+author.contacts.linkedin}" ${ext}><strong>${esc(author.name)}</strong> on LinkedIn</a></p></div></footer></main>`,{...p,post:true});
}
for (const [kind,title,values] of [['tag','Tags',p=>p.tags],['category','Categories',p=>[p.category]]]){
  const terms=[...new Set(posts.flatMap(values))].sort();
  const list=terms.map(term=>{
    const items=posts.filter(p=>values(p).includes(term));
    const route=`/${kind}/${slug(term)}/`;
    page(route,term,feed(items));
    return `<li><a href="${route}">${esc(term)} (${items.length})</a></li>`;
  });
  page('/'+title.toLowerCase()+'/',title,'<ul>'+list.join('')+'</ul>');
}
page('/404.html','NOT FOUND',"<p>You just hit a route that doesn’t exist... the sadness.</p>");
fs.writeFileSync('dist/sitemap.xml',`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${routes.map(r=>'<url><loc>'+url+r+'</loc></url>').join('\n')}</urlset>`);
fs.writeFileSync('dist/rss.xml',`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<title>${esc(siteName)}</title><link>${url}/</link><description>${esc(subtitle)}</description>
${posts.map(p=>`<item><title>${esc(p.title)}</title><link>${url+p.route}</link><guid>${url+p.route}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate>
<description>${esc(p.description)}</description><content:encoded>${esc(p.html.replace(/(src|href)="\//g,'$1="'+url+'/').replaceAll('href="#','href="'+url+p.route+'#'))}</content:encoded></item>`).join('\n')}
</channel></rss>`);
console.log('Built '+routes.length+' routes, 404, sitemap and RSS');

