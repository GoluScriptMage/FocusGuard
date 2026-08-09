// utils/popular-sites.js — Popular site database for FocusGuard

const PopularSites = {
  // Pre-defined distraction sites
  distractions: [
    { domain: "youtube.com", category: "Entertainment", blocked: true },
    { domain: "youtube.com/nearby", category: "Entertainment", blocked: true },
    { domain: "youtube.com/watch", category: "Entertainment", blocked: true },
    { domain: "facebook.com", category: "Social", blocked: true },
    { domain: "facebook.com/notes", category: "Social", blocked: true },
    { domain: "facebook.com/shorts", category: "Social", blocked: true },
    { domain: "x.com", category: "Social", blocked: true },
    { domain: "x.com/intro", category: "Social", blocked: true },
    { domain: "instagram.com", category: "Social", blocked: true },
    { domain: "instagram.com/stories", category: "Social", blocked: true },
    { domain: "tiktok.com", category: "Entertainment", blocked: true },
    { domain: "tiktok.com/video", category: "Entertainment", blocked: true },
    { domain: "reddit.com", category: "Distraction", blocked: true },
    { domain: "reddit.com/r", category: "Distraction", blocked: true },
    { domain: "linkedin.com", category: "Social", blocked: true },
    { domain: "linkedin.com/jobs", category: "Social", blocked: true },
    { domain: "snapchat.com", category: "Social", blocked: true },
    { domain: "whatsapp.com", category: "Social", blocked: true },
    { domain: "telegram.com", category: "Social", blocked: true },
    { domain: "discord.com", category: "Social", blocked: true },
    { domain: "twitch.tv", category: "Entertainment", blocked: true },
    { domain: "netflix.com", category: "Entertainment", blocked: true },
    { domain: "spotify.com", category: "Entertainment", blocked: true },
    { domain: "pinterest.com", category: "Entertainment", blocked: true },
    { domain: "flickr.com", category: "Entertainment", blocked: true },
    { domain: "tiktok.com", category: "Entertainment", blocked: true },
  ],

  // Productive sites
  productive: [
    { domain: "github.com", category: "Productive", blocked: false },
    { domain: "leetcode.com", category: "Productive", blocked: false },
    { domain: "stackoverflow.com", category: "Knowledge", blocked: false },
    { domain: "microsoft.com", category: "Productive", blocked: false },
    { domain: "apple.com", category: "Knowledge", blocked: false },
    { domain: "google.com", category: "Knowledge", blocked: false },
  ],

  // Blockable categories
  categoryPatterns: {
    "Distraction": [
      "youtube.com", "facebook.com", "twitter.com", "instagram.com", "tiktok.com",
      "reddit.com", "linkedin.com", "snapchat.com", "whatsapp.com", "telegram.com",
      "discord.com", "quora.com", "medium.com", "blog.com", "pinterest.com",
      "flickr.com", "vimeo.com", "soundcloud.com", "bandcamp.com", "artstation.com",
      "behance.net", "dribbble.com", "x.com", "twitch.tv",
    ],
    "Social": [
      "facebook.com", "twitter.com", "instagram.com", "tiktok.com",
      "linkedin.com", "reddit.com", "snapchat.com", "whatsapp.com",
      "telegram.com", "discord.com", "slack.com",
    ],
    "Gaming": [
      "twitch.tv", "youtube.com", "steam.com", "tiktok.com",
      "roblox.com", "fortnite.com", "minecraft.com", "callof Duty",
      "apex Legends", "roblox",
    ],
    "Entertainment": [
      "youtube.com", "netflix.com", "spotify.com", "twitch.tv",
      "tiktok.com", "instagram.com", "facebook.com",
      "pinterest.com", "flickr.com", "soundcloud.com",
    ],
    "Shopping": [
      "amazon.com", "ebay.com", "aliexpress.com", "paypal.com",
      "stripe.com", "shopify.com", "dropshipping.com", "etsy.com",
    ],
    "Knowledge": [
      "github.com", "leetcode.com", "stackoverflow.com",
      "code.org", "microsoft.com", "google.com",
    ],
  },

  getBlockedDomains() {
    return this.distractions.map(d => d.domain);
  },

  getCategoryForDomain(domain) {
    for (const [cat, domains] of Object.entries(this.categoryPatterns)) {
      if (domains.includes(domain)) return cat;
    }
    return "Other";
  },
};

// Category defaults
const DistractionDefaults = {
  "Distraction": [
    "youtube.com", "facebook.com", "twitter.com", "instagram.com", "tiktok.com",
    "reddit.com", "linkedin.com", "snapchat.com", "whatsapp.com", "telegram.com",
    "discord.com", "quora.com", "medium.com", "blog.com", "pinterest.com",
  ],
  "Social": [
    "facebook.com", "twitter.com", "instagram.com", "linkedin.com",
    "snapchat.com", "whatsapp.com", "telegram.com", "discord.com",
  ],
  "Gaming": [
    "twitch.tv", "youtube.com", "steam.com", "tiktok.com",
  ],
  "Entertainment": [
    "youtube.com", "netflix.com", "spotify.com", "twitch.tv",
    "tiktok.com", "instagram.com", "facebook.com",
  ],
  "Shopping": [
    "amazon.com", "ebay.com", "aliexpress.com",
  ],
  "Knowledge": [
    "github.com", "leetcode.com", "stackoverflow.com",
  ],
};