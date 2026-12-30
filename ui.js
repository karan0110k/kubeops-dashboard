const $ = id => document.getElementById(id);
const paths = {
  grid:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  box:"M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5M12 12v10M7 5l9 5",
  nodes:"M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1M7 17.5h1",
  layers:"m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5",
  shield:"M12 2 3 6v5q0 7 9 11 9-4 9-11V6L12 2Zm-4 10 3 3 5-6",
  pulse:"M2 12h5l3-9 4 18 3-9h5",
  refresh:"M20 10A8 8 0 1 0 20 15M20 4v6h-6",
  arrow:"m9 6 6 6-6 6", down:"m6 9 6 6 6-6", plus:"M12 4v16M4 12h16",
  close:"M5 5l14 14M19 5 5 19", search:"M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
  cpu:"M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  mem:"M2 5h20v12H2zM5 9v4m4-4v4m5-4v4m4-4v4M5 20h14",
  clock:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 7v5l3 2",
  info:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5M12 7v.5",
  link:"M7 17 18 6M8 6h10v10",menu:"M3 6h18M3 12h18M3 18h18"
};
const icon = (name,size=18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const esc = text => String(text).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
export {$,icon,esc};
