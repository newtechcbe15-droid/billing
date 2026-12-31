/**
 * Detect what hardware part was replaced from customer complaint text.
 * Uses word-boundary / phrase matching so words like "mic", "diagnostic",
 * or "accident" do not falsely match "IC" or "CC".
 */
export function detectReplacedPart(complaint: string): string | null {
  if (!complaint) return null;
  const c = complaint.toLowerCase().trim().replace(/\s+/g, " ");

  if (/\b(display|screen|folder|combo|touch|lcd|oled)\b/i.test(c)) {
    return "Display";
  }

  if (/\b(battery|batteries)\b/i.test(c)) {
    return "Battery";
  }

  if (/\b(cc|charging\s*board|charging\s*port|sub\s*board|type[\s-]*c\s*port)\b/i.test(c)) {
    return "CC";
  }

  if (/\bcamera\b/i.test(c)) {
    return "Camera";
  }

  if (/\b(speaker|ringer|earpiece)\b/i.test(c)) {
    return "Speaker";
  }

  if (/\b(ic|charging\s*ic|power\s*ic|audio\s*ic|display\s*ic|network\s*ic)\b/i.test(c)) {
    return "IC";
  }

  return null;
}
