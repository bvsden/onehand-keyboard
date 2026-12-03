// 把一句话切成「一弯一个」的单位：标点跟前一个字，开括号开引号跟后一个字，英文单词算一个
const splitChars = text => {
  if (typeof Intl !== "undefined" && Intl.Segmenter) return [...new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text)].map(g => g.segment);
  return [...text];
};
const OPEN = /^[\p{Ps}\p{Pi}]$/u;
const JOIN = /^[\p{P}\p{S}\s]+$/u;
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;
const WORD = /^[\p{Script=Latin}\p{Nd}]+$/u;
const WORD_END = /[\p{Script=Latin}\p{Nd}]['’]?$/u;
export function units(text) {
  const out = []; let lead = "";
  for (const g of splitChars(text)) {
    const lastUnit = out.length - 1;
    if (OPEN.test(g)) { lead += g; continue; }
    if (JOIN.test(g) && !EMOJI.test(g)) { if (lead || lastUnit < 0) lead += g; else out[lastUnit] += g; continue; }
    if (!lead && lastUnit >= 0 && WORD.test(g) && WORD_END.test(out[lastUnit])) { out[lastUnit] += g; continue; }
    out.push(lead + g); lead = "";
  }
  if (lead) { if (out.length) out[out.length - 1] += lead; else out.push(lead); }
  return out;
}
