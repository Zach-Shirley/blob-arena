// Stickers (achievements) and the skins they unlock. Pure data, shared by the menu, the HUD and the renderer.

export interface Skin { id: string; name: string }
export const SKINS: Skin[] = [
  { id: 'plain', name: 'Plain' },
  { id: 'dots', name: 'Polka' },
  { id: 'stripes', name: 'Candy' },
  { id: 'marble', name: 'Marbled' },
  { id: 'freckle', name: 'Speckled' },
  { id: 'wash', name: 'Watercolour' },
  { id: 'check', name: 'Gingham' },
  { id: 'confetti', name: 'Confetti' },
  { id: 'gold', name: 'Gold leaf' },
  { id: 'rainbow', name: 'Rainbow' },
  { id: 'night', name: 'Night ink' },
];

export interface Sticker { id: string; name: string; desc: string; skin?: string; icon: string }
export const STICKERS: Sticker[] = [
  { id: 'first', name: 'Fresh coat', desc: 'Finish your first three runs.', skin: 'dots', icon: '🖌' },
  { id: 'lunge', name: 'Lunge', desc: 'Swallow a blob with a split.', skin: 'stripes', icon: '➶' },
  { id: 'pinshot', name: 'Pin shot', desc: 'Spit paint into a tack until it fires.', skin: 'marble', icon: '📌' },
  { id: 'pinned', name: 'Pinned', desc: 'A tack you fired pops another blob.', icon: '💥' },
  { id: 'underdog', name: 'Underdog', desc: 'Land 5 bites in a single Flip.', skin: 'freckle', icon: '🦷' },
  { id: 's500', name: 'Big splash', desc: 'Reach size 500.', skin: 'wash', icon: '💧' },
  { id: 'glutton', name: 'Glutton', desc: 'Finish off 8 blobs in one run.', skin: 'check', icon: '🍽' },
  { id: 'confetti', name: 'Confetti', desc: 'Be in 16 pieces at once.', skin: 'confetti', icon: '🎉' },
  { id: 's1500', name: 'Masterpiece', desc: 'Reach size 1,500.', skin: 'gold', icon: '🖼' },
  { id: 'crown', name: 'Top of the page', desc: 'Become the biggest blob on the page.', skin: 'rainbow', icon: '👑' },
  { id: 'regicide', name: 'Dethroned', desc: 'Swallow the last piece of the #1 blob.', icon: '🗡' },
  { id: 'survivor', name: 'Survivor', desc: 'Stay alive for 5 minutes in one run.', icon: '⏳' },
  { id: 'podium', name: 'Podium', desc: 'Finish a Frenzy round in the top 3.', icon: '🏅' },
  { id: 'daydream', name: 'Daydream', desc: 'Reach size 1,000 in Doodle.', icon: '☁' },
  { id: 'hardcrown', name: 'Hard crown', desc: 'Become #1 on Hard.', skin: 'night', icon: '🌙' },
  { id: 's4000', name: 'Mural', desc: 'Reach size 4,000.', icon: '🏛' },
];
export const skinIndex = (id: string) => Math.max(0, SKINS.findIndex(s => s.id === id));
/** which sticker unlocks a skin (undefined for Plain) */
export const unlockOf = (skin: string) => STICKERS.find(s => s.skin === skin);
