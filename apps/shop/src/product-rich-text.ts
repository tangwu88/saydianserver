/** Remove editor spacing only from image strips, leaving prose and its layout intact. */
export function joinDetailImages(html: string): string {
  const image = /<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  // Mask image tokens while matching wrappers so attributes and embedded image data are left intact.
  const chunks = html.split(image);
  const images = html.match(image);
  if (!images) return html;
  const marker = "\u0000";
  if (html.includes(marker)) return html;
  const blank = "(?:\\s|&nbsp;|<br\\s*/?>)*";
  const imageBlock = new RegExp("<(p|div)\\b[^<>]*>" + blank + "(" + marker + "(?:" + blank + marker + ")*)" + blank + "</\\1>", "gi");
  const spacer = "(?:\\s|&nbsp;|<br\\s*/?>|<(p|div)\\b[^<>]*>" + blank + "</\\1>)*";
  let layout = chunks.join(marker);
  // Photo descriptions are frequently nested in both a div and a paragraph.
  for (let layer = 0; layer < 4; layer++) layout = layout.replace(imageBlock, "$2");
  layout = layout.replace(new RegExp(marker + spacer + "(?=" + marker + ")", "gi"), marker);
  let index = 0;
  return layout.replaceAll(marker, () => images[index++]!);
}

/** Layout for already sanitized storefront HTML, including native rich-text images. */
export function responsiveProductHtml(html: unknown): string {
  if (typeof html !== 'string') return '';
  return joinDetailImages(html).replace(/<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, tag => {
    const attributes = tag.slice(4, -1).replace(/\/?\s*$/, '');
    const kept: string[] = [];
    const attribute = /([^\s=/>]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/g;
    for (const match of attributes.matchAll(attribute)) {
      if (match[1] && !['style', 'width', 'height'].includes(match[1].toLowerCase())) kept.push(match[0]);
    }
    return `<img ${kept.join(' ')} style="display:block;width:100%;max-width:100%;height:auto;margin:0 auto;box-sizing:border-box;">`;
  });
}
