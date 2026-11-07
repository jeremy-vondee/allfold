/* Allfold — the icon catalogue.

   One place for the glyphs a user picks from, so an account, a wallet and a
   category all draw on the same set and a new icon is one edit rather than
   three.

   The list is grouped rather than flat because the picker is a dropdown: a
   person scanning for "coffee" looks under Food & drink, not through 200
   unordered tiles. Each group is small enough to fit on screen at once, so
   choosing a group shows every icon in it without an inner scroll — which is
   what keeps the dropdown usable inside an editor sheet that already scrolls.

   Emoji, not an icon font: they need no asset, no download and no mapping, and
   the app already uses them throughout. A shortlist per context sits on top of
   the full set so the common choices are one tap away. */

export interface IconGroup {
  name: string;
  icons: readonly string[];
}

export const ICON_GROUPS: readonly IconGroup[] = [
  {
    name: 'Money',
    icons: ['🏦', '💳', '💵', '💰', '🪙', '💷', '💶', '💴', '🧾', '🏧', '💸', '💹', '🏛️', '🪪', '📇', '🧧'],
  },
  {
    name: 'Wallets',
    icons: ['👛', '👝', '👜', '💼', '🧳', '🎒', '📁', '🗂️', '🔐', '💎', '🛅', '🔑'],
  },
  {
    name: 'Shopping',
    icons: ['🛒', '🛍️', '🏬', '🏪', '👗', '👕', '👟', '🧥', '👒', '💄', '🧴', '🧸', '🎁', '📦', '🏷️', '🪞'],
  },
  {
    name: 'Food',
    icons: ['🍽️', '🍔', '🍕', '🍣', '🍜', '🍰', '☕', '🍺', '🍷', '🥗', '🥐', '🍎', '🍳', '🥡', '🍫', '🧁'],
  },
  {
    name: 'Transport',
    icons: ['🚇', '🚌', '🚗', '🚕', '🚲', '🛴', '🚂', '⛽', '🅿️', '🛵', '🚢', '🚁', '🚦', '🛺'],
  },
  {
    name: 'Home',
    icons: ['🏠', '🏡', '🔑', '💡', '💧', '🔥', '📶', '📱', '🌐', '🧹', '🛠️', '🪑', '🛋️', '🧺', '🗑️', '🔌'],
  },
  {
    name: 'Health',
    icons: ['💊', '🩺', '🏥', '🦷', '🧘', '🏋️', '🩹', '💉', '🧬', '🫀', '🧠', '👓', '🥗', '🚿'],
  },
  {
    name: 'Leisure',
    icons: ['🎬', '📺', '🎮', '🎵', '🎧', '🎨', '📚', '⚽', '🎾', '🏓', '🎳', '🎤', '🎭', '🎟️', '🏖️', '⛰️', '🎯'],
  },
  {
    name: 'Work',
    icons: ['🧑‍💻', '🖥️', '📈', '📊', '📅', '✉️', '📞', '🏢', '🎓', '📝', '🖊️', '⚙️', '🔧', '🧰', '📎', '🗓️'],
  },
  {
    name: 'Invest',
    icons: ['📈', '📉', '💹', '₿', '🪙', '💎', '🐂', '🐻', '💱', '🏦', '🧾', '📊', '🌐', '⚖️'],
  },
  {
    name: 'People',
    icons: ['👤', '👥', '👨‍👩‍👧', '👶', '🐶', '🐱', '❤️', '🎂', '💍', '🧑‍🤝‍🧑', '👵', '🧑‍🎓', '🙋', '🤝'],
  },
  {
    name: 'Travel',
    icons: ['✈️', '🏨', '🗺️', '🧭', '🎫', '🏝️', '🗽', '🏰', '🚢', '🌍', '🛂', '🌅', '🧳', '🚕'],
  },
  {
    name: 'Other',
    icons: ['⭐', '✨', '🔖', '🏆', '🎯', '🔔', '📌', '🔒', '🌱', '♻️', '⏰', '✅', '❓', '🏳️', '🪄', '🧩'],
  },
];

/** Every icon, flattened and de-duplicated. De-duplicated because a glyph
    appears in more than one group on purpose (📈 under both Work and Invest);
    a search should not show the same tile twice. */
export const ALL_ICONS: readonly string[] = [
  ...new Set(ICON_GROUPS.flatMap((g) => g.icons)),
];

/** What each icon means, in the user's words. An emoji carries no text, so
    without this a search for "coffee" would find nothing. Kept to the words a
    person would actually type, and lower-case because matching lower-cases the
    query too. An icon with no entry still matches on its group's name. */
export const ICON_WORDS: Readonly<Record<string, string>> = {
  '🏦': 'bank savings building',
  '💳': 'card credit debit payment',
  '💵': 'cash money note dollar',
  '💰': 'money bag savings',
  '🪙': 'coin money crypto',
  '💷': 'pound sterling cash uk',
  '💶': 'euro cash',
  '💴': 'yen cash japan',
  '🧾': 'receipt bill invoice',
  '🏧': 'atm cash machine',
  '💸': 'spend spending transfer',
  '💹': 'growth chart stock up',
  '🏛️': 'bank institution government',
  '🪪': 'id card licence',
  '📇': 'contacts card index',
  '🧧': 'red envelope gift',
  '👛': 'purse wallet',
  '👝': 'pouch clutch bag',
  '👜': 'handbag bag',
  '💼': 'briefcase work business',
  '🧳': 'luggage suitcase travel',
  '🎒': 'backpack school',
  '📁': 'folder file',
  '🗂️': 'files dividers',
  '🔐': 'lock secure locked',
  '💎': 'diamond jewel luxury',
  '🛅': 'left luggage storage',
  '🔑': 'key home rent',
  '🛒': 'shopping cart groceries supermarket',
  '🛍️': 'shopping bags retail',
  '🏬': 'department store shop',
  '🏪': 'convenience shop store',
  '👗': 'dress clothes fashion',
  '👕': 'shirt t-shirt clothes',
  '👟': 'trainers shoes sneakers',
  '🧥': 'coat jacket clothes',
  '👒': 'hat clothes',
  '💄': 'makeup cosmetics beauty',
  '🧴': 'lotion toiletries',
  '🧸': 'teddy toy child',
  '🎁': 'gift present',
  '📦': 'parcel package delivery',
  '🏷️': 'tag label',
  '🪞': 'mirror',
  '🍽️': 'food dining restaurant eat out',
  '🍔': 'burger fast food',
  '🍕': 'pizza takeaway',
  '🍣': 'sushi japanese food',
  '🍜': 'noodles ramen food',
  '🍰': 'cake dessert',
  '☕': 'coffee cafe tea',
  '🍺': 'beer pub drinks',
  '🍷': 'wine drinks',
  '🥗': 'salad healthy food',
  '🥐': 'croissant bakery breakfast',
  '🍎': 'apple fruit groceries',
  '🍳': 'breakfast egg cooking',
  '🥡': 'takeaway takeout food',
  '🍫': 'chocolate sweets',
  '🧁': 'cupcake bakery',
  '🚇': 'tube metro underground train',
  '🚌': 'bus transport',
  '🚗': 'car drive',
  '🚕': 'taxi cab',
  '🚲': 'bicycle bike cycle',
  '🛴': 'scooter',
  '🚂': 'train rail',
  '⛽': 'fuel petrol diesel',
  '🅿️': 'parking car park',
  '🛵': 'moped scooter motorbike',
  '🚢': 'ship ferry cruise',
  '🚁': 'helicopter',
  '🚦': 'traffic lights',
  '🛺': 'rickshaw',
  '🏠': 'home house rent mortgage',
  '🏡': 'house home garden',
  '💡': 'electricity bills utilities idea',
  '💧': 'water bills utilities',
  '🔥': 'gas heating fire',
  '📶': 'wifi internet signal',
  '📱': 'mobile phone bills',
  '🌐': 'internet web globe',
  '🧹': 'cleaning broom',
  '🛠️': 'tools repairs diy',
  '🪑': 'chair furniture',
  '🛋️': 'sofa furniture',
  '🧺': 'laundry basket',
  '🗑️': 'bin waste rubbish',
  '🔌': 'plug power electricity',
  '💊': 'medicine pills pharmacy health',
  '🩺': 'doctor stethoscope health',
  '🏥': 'hospital health',
  '🦷': 'dentist teeth dental',
  '🧘': 'yoga meditation wellbeing',
  '🏋️': 'gym weights fitness',
  '🩹': 'plaster bandage health',
  '💉': 'vaccine injection health',
  '🧬': 'dna science',
  '🫀': 'heart organ health',
  '🧠': 'brain mind health',
  '👓': 'glasses optician',
  '🚿': 'shower water',
  '🎬': 'film cinema movies',
  '📺': 'television tv subscriptions streaming',
  '🎮': 'gaming games console',
  '🎵': 'music note',
  '🎧': 'headphones music',
  '🎨': 'art paint hobby',
  '📚': 'books education reading',
  '⚽': 'football sport',
  '🎾': 'tennis sport',
  '🏓': 'table tennis sport',
  '🎳': 'bowling sport',
  '🎤': 'microphone karaoke singing',
  '🎭': 'theatre arts',
  '🎟️': 'ticket event',
  '🏖️': 'beach holiday',
  '⛰️': 'mountain outdoors',
  '🎯': 'target goal savings',
  '🧑‍💻': 'developer laptop work',
  '🖥️': 'computer desktop work',
  '📈': 'chart up stocks invest growth',
  '📊': 'chart bar reports analytics',
  '📅': 'calendar date',
  '✉️': 'email mail',
  '📞': 'phone call',
  '🏢': 'office building work',
  '🎓': 'graduation education tuition',
  '📝': 'note writing',
  '🖊️': 'pen writing',
  '⚙️': 'settings gear',
  '🔧': 'wrench repair',
  '🧰': 'toolbox tools',
  '📎': 'paperclip',
  '🗓️': 'calendar planner',
  '📉': 'chart down loss invest',
  '₿': 'bitcoin crypto',
  '🐂': 'bull market invest',
  '🐻': 'bear market invest',
  '💱': 'exchange currency fx',
  '⚖️': 'balance scales',
  '👤': 'person user',
  '👥': 'people group',
  '👨‍👩‍👧': 'family children',
  '👶': 'baby child',
  '🐶': 'dog pet',
  '🐱': 'cat pet',
  '❤️': 'heart love',
  '🎂': 'birthday cake',
  '💍': 'ring wedding',
  '🧑‍🤝‍🧑': 'couple people',
  '👵': 'grandparent elderly',
  '🧑‍🎓': 'student graduate',
  '🙋': 'person asking',
  '🤝': 'handshake deal',
  '✈️': 'flight plane travel holiday',
  '🏨': 'hotel stay travel',
  '🗺️': 'map travel',
  '🧭': 'compass travel',
  '🎫': 'ticket travel booking',
  '🏝️': 'island holiday',
  '🗽': 'statue liberty usa',
  '🏰': 'castle landmark',
  '🌍': 'world globe travel',
  '🛂': 'passport border travel',
  '🌅': 'sunrise holiday',
  '⭐': 'star favourite',
  '✨': 'sparkle special',
  '🔖': 'bookmark',
  '🏆': 'trophy win',
  '🔔': 'bell reminder',
  '📌': 'pin important',
  '🔒': 'lock secure',
  '🌱': 'seedling growth',
  '♻️': 'recycle',
  '⏰': 'alarm clock reminder',
  '✅': 'tick done',
  '❓': 'question unknown',
  '🏳️': 'flag',
  '🪄': 'magic wand',
  '🧩': 'puzzle piece',
};

/** Search the catalogue by word. A query matches an icon when its keywords
    contain it, or when the name of *any* group the icon belongs to does — so
    "travel" finds every icon filed under Travel, including the ones that also
    sit in another group. */
export function searchIcons(query: string): readonly string[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return ALL_ICONS.filter((e) => {
    if ((ICON_WORDS[e] ?? '').includes(q)) return true;
    return ICON_GROUPS.some((g) => g.icons.includes(e) && g.name.toLowerCase().includes(q));
  });
}

/** The shortlists the editors lead with. A suggested icon sits in the first
    tab of the dropdown, so the usual choices are one tap and the full set is
    one tab away. */
export const ACCOUNT_ICONS: readonly string[] = [
  '🏦', '💳', '💵', '🪙', '📈', '🟠', '🟣', '🔵', '💠', '🏛️', '🎟️', '💰',
];

export const WALLET_ICONS: readonly string[] = [
  '💼', '👛', '💳', '🏦', '✈️', '🎯', '🏠', '📈', '🛒', '🎁', '💰', '🧳',
];

export const CATEGORY_ICONS: readonly string[] = [
  '🍽️', '🛒', '🚇', '💡', '🛍️', '💊', '📺', '🏠', '✈️', '🎁', '💷', '🏷️',
];
