import type { RepoMeta } from './types';
// Captured from the GitHub REST API + repo trees/READMEs. Re-sync live from the app header.
export const SNAPSHOT_DATE = '2026-11-28';
export const SNAPSHOT: Record<string, RepoMeta> = {
 "sdlc-framework": {
  "name": "sdlc-framework",
  "stars": 1,
  "forks": 0,
  "issues": 0,
  "sizeKb": 1030,
  "created": "2026-11-16",
  "pushed": "2026-11-28T22:04:34Z",
  "license": "MIT",
  "homepage": null,
  "pages": false,
  "language": "JavaScript",
  "topics": [
   "autonomous-agents",
   "llm",
   "prompts",
   "sdlc",
   "security-audit",
   "testing"
  ],
  "branch": "main",
  "commits": 41,
  "ci": {
   "total": 56,
   "workflows": [
    {
     "name": "pipeline",
     "conclusion": "success",
     "date": "2026-11-28"
    }
   ]
  },
  "anatomy": {
   "files": 205,
   "dirs": [
    {
     "name": "pipeline",
     "count": 142
    },
    {
     "name": "comprehensive-development-lifecycle-prompts",
     "count": 40
    },
    {
     "name": "(root)",
     "count": 16
    },
    {
     "name": "src",
     "count": 6
    },
    {
     "name": ".github",
     "count": 1
    }
   ],
   "ext": [
    {
     "ext": "mjs",
     "count": 82
    },
    {
     "ext": "md",
     "count": 53
    },
    {
     "ext": "json",
     "count": 25
    },
    {
     "ext": "ts",
     "count": 23
    },
    {
     "ext": "tsx",
     "count": 12
    },
    {
     "ext": "gitignore",
     "count": 2
    },
    {
     "ext": "css",
     "count": 2
    }
   ],
   "signals": {
    "testFiles": 32,
    "workflows": 1,
    "docker": false,
    "license": true,
    "security": false,
    "envExample": true,
    "lockfile": true,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 53
   }
  }
 },
 "toolscour": {
  "name": "toolscour",
  "stars": 1,
  "forks": 0,
  "issues": 1,
  "sizeKb": 146704,
  "created": "2026-09-16",
  "pushed": "2026-11-28T16:26:12Z",
  "license": null,
  "homepage": "https://knarayanareddy.github.io/toolscour/",
  "pages": true,
  "language": "JavaScript",
  "topics": [],
  "branch": "main",
  "commits": 134,
  "ci": {
   "total": 179,
   "workflows": [
    {
     "name": "Deploy to GitHub Pages",
     "conclusion": "success",
     "date": "2026-11-28"
    }
   ]
  },
  "anatomy": {
   "files": 39,
   "dirs": [
    {
     "name": "web",
     "count": 27
    },
    {
     "name": "pipeline",
     "count": 5
    },
    {
     "name": "docs",
     "count": 4
    },
    {
     "name": "(root)",
     "count": 2
    },
    {
     "name": ".github",
     "count": 1
    }
   ],
   "ext": [
    {
     "ext": "json",
     "count": 17
    },
    {
     "ext": "md",
     "count": 5
    },
    {
     "ext": "py",
     "count": 5
    },
    {
     "ext": "jsx",
     "count": 5
    },
    {
     "ext": "js",
     "count": 3
    },
    {
     "ext": "yml",
     "count": 1
    },
    {
     "ext": "gitignore",
     "count": 1
    }
   ],
   "signals": {
    "testFiles": 0,
    "workflows": 1,
    "docker": false,
    "license": false,
    "security": false,
    "envExample": false,
    "lockfile": true,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 5
   }
  }
 },
 "AI-Daily": {
  "name": "AI-Daily",
  "stars": 1,
  "forks": 0,
  "issues": 0,
  "sizeKb": 14400,
  "created": "2026-09-17",
  "pushed": "2026-11-28T16:17:09Z",
  "license": null,
  "homepage": "https://knarayanareddy.github.io/AI-Daily/",
  "pages": true,
  "language": "JavaScript",
  "topics": [
   "ai",
   "anthropic-claude",
   "data",
   "gemini",
   "groq",
   "openai"
  ],
  "branch": "main",
  "commits": 184,
  "ci": {
   "total": 214,
   "workflows": [
    {
     "name": "CI",
     "conclusion": "failure",
     "date": "2026-11-28"
    },
    {
     "name": "Collect daily briefing candidates",
     "conclusion": "failure",
     "date": "2026-11-28"
    }
   ]
  },
  "anatomy": {
   "files": 235,
   "dirs": [
    {
     "name": "data",
     "count": 86
    },
    {
     "name": "docs",
     "count": 31
    },
    {
     "name": "src",
     "count": 31
    },
    {
     "name": "public",
     "count": 29
    },
    {
     "name": "(root)",
     "count": 19
    },
    {
     "name": "workers",
     "count": 17
    },
    {
     "name": "scripts",
     "count": 8
    },
    {
     "name": "tests",
     "count": 8
    },
    {
     "name": ".github",
     "count": 3
    },
    {
     "name": "staging",
     "count": 3
    }
   ],
   "ext": [
    {
     "ext": "json",
     "count": 79
    },
    {
     "ext": "md",
     "count": 35
    },
    {
     "ext": "jpg",
     "count": 35
    },
    {
     "ext": "mjs",
     "count": 31
    },
    {
     "ext": "tsx",
     "count": 26
    },
    {
     "ext": "xml",
     "count": 6
    },
    {
     "ext": "ts",
     "count": 6
    }
   ],
   "signals": {
    "testFiles": 16,
    "workflows": 3,
    "docker": true,
    "license": false,
    "security": false,
    "envExample": false,
    "lockfile": true,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 35
   }
  }
 },
 "AI-Arsenal": {
  "name": "AI-Arsenal",
  "stars": 1,
  "forks": 4,
  "issues": 12,
  "sizeKb": 23133,
  "created": "2026-06-13",
  "pushed": "2026-11-27T17:38:58Z",
  "license": "MIT",
  "homepage": "https://knarayanareddy.github.io/AI-Arsenal/",
  "pages": true,
  "language": "JavaScript",
  "topics": [],
  "branch": "main",
  "commits": 552,
  "ci": {
   "total": 1679,
   "workflows": [
    {
     "name": "Data Release Refresh",
     "conclusion": "failure",
     "date": "2026-11-28"
    },
    {
     "name": "No-Skip-CI Enforcement",
     "conclusion": "success",
     "date": "2026-11-27"
    },
    {
     "name": "Post-Merge Verification",
     "conclusion": "failure",
     "date": "2026-11-27"
    },
    {
     "name": "CodeQL",
     "conclusion": "success",
     "date": "2026-11-27"
    }
   ]
  },
  "anatomy": {
   "files": 1883,
   "dirs": [
    {
     "name": "content",
     "count": 1450
    },
    {
     "name": "quarantine",
     "count": 98
    },
    {
     "name": "scripts",
     "count": 87
    },
    {
     "name": "web",
     "count": 52
    },
    {
     "name": "tests",
     "count": 51
    },
    {
     "name": "docs",
     "count": 46
    },
    {
     "name": ".github",
     "count": 22
    },
    {
     "name": "data",
     "count": 22
    },
    {
     "name": "(root)",
     "count": 20
    },
    {
     "name": "schemas",
     "count": 14
    }
   ],
   "ext": [
    {
     "ext": "md",
     "count": 1640
    },
    {
     "ext": "js",
     "count": 128
    },
    {
     "ext": "json",
     "count": 62
    },
    {
     "ext": "yml",
     "count": 20
    },
    {
     "ext": "tsx",
     "count": 18
    },
    {
     "ext": "gitignore",
     "count": 2
    },
    {
     "ext": "ts",
     "count": 2
    }
   ],
   "signals": {
    "testFiles": 51,
    "workflows": 11,
    "docker": false,
    "license": true,
    "security": true,
    "envExample": false,
    "lockfile": true,
    "changelog": true,
    "contributing": true,
    "dependabot": true,
    "docsMd": 1640
   }
  }
 },
 "Aeroscribe": {
  "name": "Aeroscribe",
  "stars": 1,
  "forks": 0,
  "issues": 6,
  "sizeKb": 10629,
  "created": "2026-04-26",
  "pushed": "2026-11-27T13:07:06Z",
  "license": "MIT",
  "homepage": "https://knarayanareddy.github.io/Aeroscribe/",
  "pages": true,
  "language": "TypeScript",
  "topics": [],
  "branch": "main",
  "commits": 94,
  "ci": {
   "total": 206,
   "workflows": [
    {
     "name": "CI",
     "conclusion": "success",
     "date": "2026-11-27"
    },
    {
     "name": "npm_and_yarn in / for @testing-library/user-event, @vitest/coverage-v8, jsdom, vitest - Update #1734739186",
     "conclusion": "success",
     "date": "2026-11-27"
    },
    {
     "name": "npm_and_yarn in / for @testing-library/user-event, @vitest/coverage-v8, jsdom, vitest - Update #1718907171",
     "conclusion": "success",
     "date": "2026-11-20"
    }
   ]
  },
  "anatomy": {
   "files": 345,
   "dirs": [
    {
     "name": "apps",
     "count": 161
    },
    {
     "name": "services",
     "count": 119
    },
    {
     "name": "(root)",
     "count": 20
    },
    {
     "name": "packages",
     "count": 19
    },
    {
     "name": ".github",
     "count": 9
    },
    {
     "name": "docs",
     "count": 6
    },
    {
     "name": "specs",
     "count": 5
    },
    {
     "name": "scripts",
     "count": 4
    },
    {
     "name": "docker",
     "count": 2
    }
   ],
   "ext": [
    {
     "ext": "ts",
     "count": 174
    },
    {
     "ext": "tsx",
     "count": 69
    },
    {
     "ext": "json",
     "count": 31
    },
    {
     "ext": "md",
     "count": 16
    },
    {
     "ext": "mp3",
     "count": 10
    },
    {
     "ext": "yml",
     "count": 8
    },
    {
     "ext": "woff2",
     "count": 6
    }
   ],
   "signals": {
    "testFiles": 68,
    "workflows": 5,
    "docker": true,
    "license": true,
    "security": true,
    "envExample": true,
    "lockfile": true,
    "changelog": false,
    "contributing": true,
    "dependabot": true,
    "docsMd": 16
   }
  }
 },
 "openagent": {
  "name": "openagent",
  "stars": 0,
  "forks": 0,
  "issues": 0,
  "sizeKb": 468,
  "created": "2026-11-24",
  "pushed": "2026-11-26T17:35:31Z",
  "license": "MIT",
  "homepage": null,
  "pages": false,
  "language": "HTML",
  "topics": [],
  "branch": "main",
  "commits": 19,
  "ci": {
   "total": 13,
   "workflows": [
    {
     "name": "CI",
     "conclusion": "failure",
     "date": "2026-11-26"
    }
   ]
  },
  "anatomy": {
   "files": 106,
   "dirs": [
    {
     "name": "src",
     "count": 46
    },
    {
     "name": "review",
     "count": 26
    },
    {
     "name": "tests",
     "count": 14
    },
    {
     "name": "prototypes",
     "count": 7
    },
    {
     "name": "(root)",
     "count": 5
    },
    {
     "name": "deploy",
     "count": 5
    },
    {
     "name": ".github",
     "count": 1
    },
    {
     "name": "docs",
     "count": 1
    },
    {
     "name": "examples",
     "count": 1
    }
   ],
   "ext": [
    {
     "ext": "py",
     "count": 60
    },
    {
     "ext": "tsx",
     "count": 12
    },
    {
     "ext": "ts",
     "count": 9
    },
    {
     "ext": "md",
     "count": 7
    },
    {
     "ext": "json",
     "count": 5
    },
    {
     "ext": "yml",
     "count": 2
    },
    {
     "ext": "example",
     "count": 2
    }
   ],
   "signals": {
    "testFiles": 14,
    "workflows": 1,
    "docker": true,
    "license": true,
    "security": false,
    "envExample": true,
    "lockfile": true,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 7
   }
  }
 },
 "Invitz": {
  "name": "Invitz",
  "stars": 0,
  "forks": 0,
  "issues": 0,
  "sizeKb": 391,
  "created": "2026-11-26",
  "pushed": "2026-11-26T16:31:42Z",
  "license": null,
  "homepage": null,
  "pages": false,
  "language": "TypeScript",
  "topics": [],
  "branch": "main",
  "commits": 7,
  "ci": {
   "total": 6,
   "workflows": [
    {
     "name": "CI",
     "conclusion": "success",
     "date": "2026-11-26"
    }
   ]
  },
  "anatomy": {
   "files": 109,
   "dirs": [
    {
     "name": "src",
     "count": 62
    },
    {
     "name": "docs",
     "count": 15
    },
    {
     "name": "(root)",
     "count": 11
    },
    {
     "name": "tests",
     "count": 11
    },
    {
     "name": "drizzle",
     "count": 7
    },
    {
     "name": "scripts",
     "count": 2
    },
    {
     "name": ".github",
     "count": 1
    }
   ],
   "ext": [
    {
     "ext": "ts",
     "count": 53
    },
    {
     "ext": "tsx",
     "count": 23
    },
    {
     "ext": "md",
     "count": 16
    },
    {
     "ext": "json",
     "count": 7
    },
    {
     "ext": "sql",
     "count": 3
    },
    {
     "ext": "mjs",
     "count": 2
    },
    {
     "ext": "example",
     "count": 1
    }
   ],
   "signals": {
    "testFiles": 11,
    "workflows": 1,
    "docker": false,
    "license": false,
    "security": false,
    "envExample": true,
    "lockfile": true,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 16
   }
  }
 },
 "Hive": {
  "name": "Hive",
  "stars": 0,
  "forks": 0,
  "issues": 1,
  "sizeKb": 553,
  "created": "2026-11-25",
  "pushed": "2026-11-26T16:12:44Z",
  "license": null,
  "homepage": null,
  "pages": false,
  "language": "TypeScript",
  "topics": [],
  "branch": "main",
  "commits": 21,
  "ci": {
   "total": 33,
   "workflows": [
    {
     "name": "CI",
     "conclusion": "success",
     "date": "2026-11-26"
    }
   ]
  },
  "anatomy": {
   "files": 104,
   "dirs": [
    {
     "name": "src",
     "count": 44
    },
    {
     "name": "tests",
     "count": 22
    },
    {
     "name": "(root)",
     "count": 21
    },
    {
     "name": "docs",
     "count": 7
    },
    {
     "name": "scripts",
     "count": 5
    },
    {
     "name": "db",
     "count": 2
    },
    {
     "name": ".github",
     "count": 1
    },
    {
     "name": "bin",
     "count": 1
    },
    {
     "name": "e2e",
     "count": 1
    }
   ],
   "ext": [
    {
     "ext": "ts",
     "count": 54
    },
    {
     "ext": "md",
     "count": 13
    },
    {
     "ext": "tsx",
     "count": 13
    },
    {
     "ext": "mjs",
     "count": 7
    },
    {
     "ext": "json",
     "count": 5
    },
    {
     "ext": "yml",
     "count": 2
    },
    {
     "ext": "sql",
     "count": 2
    }
   ],
   "signals": {
    "testFiles": 23,
    "workflows": 1,
    "docker": true,
    "license": false,
    "security": false,
    "envExample": true,
    "lockfile": true,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 13
   }
  }
 },
 "edge-hybrid-agent": {
  "name": "edge-hybrid-agent",
  "stars": 1,
  "forks": 0,
  "issues": 1,
  "sizeKb": 3571,
  "created": "2026-09-28",
  "pushed": "2026-11-16T18:14:30Z",
  "license": null,
  "homepage": null,
  "pages": false,
  "language": "Kotlin",
  "topics": [],
  "branch": "main",
  "commits": 97,
  "ci": {
   "total": 280,
   "workflows": [
    {
     "name": "Cloud Autonomous Edge Hybrid Agent Builder",
     "conclusion": "success",
     "date": "2026-11-28"
    }
   ]
  },
  "anatomy": {
   "files": 238,
   "dirs": [
    {
     "name": "app",
     "count": 178
    },
    {
     "name": "(root)",
     "count": 17
    },
    {
     "name": "shots",
     "count": 16
    },
    {
     "name": "device-backup",
     "count": 12
    },
    {
     "name": "tools",
     "count": 5
    },
    {
     "name": ".github",
     "count": 3
    },
    {
     "name": "gradle",
     "count": 3
    },
    {
     "name": "dashboard",
     "count": 2
    },
    {
     "name": "docs",
     "count": 1
    },
    {
     "name": "logs",
     "count": 1
    }
   ],
   "ext": [
    {
     "ext": "kt",
     "count": 168
    },
    {
     "ext": "png",
     "count": 16
    },
    {
     "ext": "db",
     "count": 11
    },
    {
     "ext": "py",
     "count": 6
    },
    {
     "ext": "md",
     "count": 5
    },
    {
     "ext": "xml",
     "count": 5
    },
    {
     "ext": "js",
     "count": 4
    }
   ],
   "signals": {
    "testFiles": 43,
    "workflows": 3,
    "docker": false,
    "license": false,
    "security": false,
    "envExample": true,
    "lockfile": false,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 5
   }
  }
 },
 "cryogenic-systems": {
  "name": "cryogenic-systems",
  "stars": 0,
  "forks": 0,
  "issues": 0,
  "sizeKb": 14,
  "created": "2026-11-03",
  "pushed": "2026-11-03T14:52:28Z",
  "license": null,
  "homepage": null,
  "pages": false,
  "language": null,
  "topics": [],
  "branch": "main",
  "commits": null,
  "ci": {
   "total": 0,
   "workflows": []
  },
  "anatomy": {
   "files": 6,
   "dirs": [
    {
     "name": "(root)",
     "count": 6
    }
   ],
   "ext": [
    {
     "ext": "md",
     "count": 6
    }
   ],
   "signals": {
    "testFiles": 0,
    "workflows": 0,
    "docker": false,
    "license": false,
    "security": false,
    "envExample": false,
    "lockfile": false,
    "changelog": false,
    "contributing": false,
    "dependabot": false,
    "docsMd": 6
   }
  }
 }
};
