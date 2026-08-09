// utils/categories.js — Domain categorization engine for FocusGuard

// Category classification patterns
const CategoryPatterns = {
  Adult: [
    "xxx", "porn", "hentai", "erotic", "fetish", "camgirl", "camboy",
    "camshow", "livecam", "livejasmin", "chaturbate", "stripchat",
    "onlyfans", "fansly", "redtube", "youporn", "spankbang",
    "rule34", "nhentai", "literotica", "adult", "pornhub",
    "porn", "adult", "xxx",
  ],
  Gambling: [
    "bet365", "betway", "betmgm", "betonline", "betsafe", "betsson",
    "betfair", "casino", "gambl", "pokerstars", "partypoker",
    "draftkings", "fanduel", "jackpot", "sportsbook", "roobet",
    "stake.com", "bovada", "1xbet", "22bet", "slotomania",
    "gambling", "lottery", "betting", "sports",
  ],
  Scam: [
    "phish", "malware", "trojan", "warez", "torrent", "xxx",
  ],
  Distraction: [
    "youtube", "facebook", "twitter", "instagram", "tiktok",
    "reddit", "reddit", "linkedin", "snapchat", "whatsapp",
    "tiktok", "youtube", "pinterest", "flickr", "netflix",
    "spotify", "twitch", "discord", "telegram", "sapp",
    "whatsapp", "telegram", "snapchat", "instagram", "facebook",
    "twitter", "twitter", "linkedin", "reddit", "quora",
    "medium", "blog", "news", "reddit", "reddit",
    "reddit", "reddit", "youtube", "twitch", "tiktok",
    "instagram", "facebook", "pinterest", "flickr",
    "netflix", "spotify", "apple", "google", "microsoft", "adobe",
  ],
  Dangerous: [
    "porn", "hentai", "erotic", "fetish", "xxx",
    "bet365", "casino", "gambling", "poker", "1xbet", "22bet",
    "phish", "malware", "trojan", "scam",
  ],
  Productive: [
    "github", "gitlab", "stackoverflow", "stackoverflow", "leetcode",
    "golang", "python", "java", "javascript", "code", "coder",
    "dev", "developer", "code", "coding", "code",
    "hack", "hackerrank", "codeforces", "leetcode", "code",
    "kaggle", "hack", "arxiv", "academic", "research",
    "paper", "scientific", "pub", "pubmed", "jstor",
  ],
  Entertainment: [
    "youtube", "facebook", "twitter", "instagram", "tiktok",
    "reddit", "quora", "medium", "netflix", "spotify",
    "twitch", "discord", "telegram", "sapp", "whatsapp",
    "linkedin", "pinterest", "flickr", "snapchat", "reddit",
    "tiktok", "youtube", "facebook", "instagram",
  ],
  Shopping: [
    "amazon", "ebay", "aliexpress", "paypal", "stripe",
    "shopify", "dropshipping", "etsy", "pinterest", "walmart",
    "target", "bestbuy", "mall", "amazon", "ebay", "alibaba",
  ],
  Knowledge: [
    "edu", "university", "academic", "online", "course",
    "learn", "training", "skills", "knowledge", "tutorial",
    "school", "university", "textbook", "library",
  ],
  Social: [
    "facebook", "twitter", "instagram", "tiktok", "linkedin",
    "reddit", "quora", "snapchat", "whatsapp", "telegram",
    "discord", "slack", "microsoft", "google", "apple",
    "zoom", "meet", "skype", "discord",
  ],
};

const CategoryLabels = {
  Adult: "Adult",
  Gambling: "Gambling",
  Scam: "Scam",
  Distraction: "Distraction",
  Dangerous: "Dangerous",
  Productive: "Productive",
  Entertainment: "Entertainment",
  Shopping: "Shopping",
  Knowledge: "Knowledge",
  Social: "Social",
};

// ─── Categorize a domain ───
function categorize(domain) {
  const d = domain.toLowerCase();

  for (const [cat, keywords] of Object.entries(CategoryPatterns)) {
    for (const keyword of keywords) {
      if (d.includes(keyword) || d.includes(keyword.replace(/\*/g, ".*"))) {
        return cat;
      }
    }
  }

  return "Other";
}

// ─── Check if category is distracting ───
function isDistraction(category) {
  return ["Distraction", "Entertainment", "Social", "Shopping", "Scam"].includes(category);
}

// ─── Check if category is dangerous ───
function isDangerous(category) {
  return ["Adult", "Gambling", "Scam"].includes(category);
}

// ─── Check if category is productive ───
function isProductive(category) {
  return category === "Productive" || category === "Knowledge";
}

// ─── Check if category is neutral ───
function isNeutral(category) {
  return category === "Other";
}

// ─── Get distraction defaults ───
function getDistractionDefaults() {
  return {
    "distraction": ["youtube", "facebook", "twitter", "instagram", "tiktok", "reddit", "linkedin", "snapchat", "whatsapp", "telegram", "discord", "linkedin", "quora", "medium", "blog", "news", "reddit", "twitch", "spotify", "netflix", "pinterest", "flickr", "vimeo", "soundcloud", "bandcamp", "artstation", "behance", "dribbble"],
    "social": ["facebook", "twitter", "instagram", "linkedin", "reddit", "snapchat", "whatsapp", "telegram", "discord", "slack"],
    "gaming": ["twitch", "youtube", "steam", "gaming", "tiktok", "roblox", "fortnite", "minecraft", "call of duty", "apex", "fortnite", "roblox", "roblox"],
    "news": ["reddit", "news", "theverge", "techcrunch", "wired", "arstechnica", "podcast", "podcast"],
    "entertainment": ["youtube", "twitch", "netflix", "spotify", "tiktok", "instagram", "facebook", "snapchat", "reddit", "medium", "blog", "pinterest"],
    "shopping": ["amazon", "ebay", "aliexpress", "paypal", "stripe", "shopify", "dropshipping"],
  };
}

// ─── Get distraction domain defaults ───
function getDistractionDefaults() {
  return {
    "distraction": ["youtube", "facebook", "twitter", "instagram", "tiktok", "reddit", "linkedin", "snapchat", "whatsapp", "telegram", "discord", "quora", "medium", "blog", "news", "twitch", "spotify", "netflix", "pinterest", "flickr", "vimeo", "soundcloud", "bandcamp", "artstation", "behance", "dribbble"],
    "social": ["facebook", "twitter", "instagram", "linkedin", "reddit", "snapchat", "whatsapp", "telegram", "discord", "slack"],
    "gaming": ["twitch", "youtube", "steam", "gaming", "tiktok", "roblox", "fortnite", "minecraft", "call of duty", "apex", "roblox"],
    "news": ["reddit", "news", "theverge", "techcrunch", "wired", "arstechnica", "podcast", "podcast"],
    "entertainment": ["youtube", "twitch", "netflix", "spotify", "tiktok", "instagram", "facebook", "snapchat", "reddit", "medium", "blog", "pinterest"],
    "shopping": ["amazon", "ebay", "aliexpress", "paypal", "stripe", "shopify", "dropshipping"],
  };
}