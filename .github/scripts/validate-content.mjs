#!/usr/bin/env node

/**
 * Validates blog post frontmatter for project content conventions:
 * - `title` in sentence case (proper nouns must be allowlisted below)
 * - `description` between 70 and 160 characters
 * - `tags` lowercase kebab-case, no duplicates
 * - `pubDate` not in the future (drafts are exempt)
 * - `author` present when `aiGeneratedContent` is true
 *
 * Usage: node validate-content.mjs [--json] <file...>
 * Run with no file arguments to validate every post in src/content/posts.
 * Exit code: 0 if valid, 1 if issues found.
 */

import { readFileSync, readdirSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { extname, join } from 'path';

// Proper nouns and acronyms that may keep their casing inside a title.
// extend when a real proper noun trips
const TITLE_ALLOWLIST = [
    'AI',
    'LLM',
    'LLMs',
    'API',
    'SDK',
    'MCP',
    'CI/CD',
    // technical acronyms and initialisms that keep their uppercase form
    'CDN',
    'CLI',
    'CMS',
    'CPU',
    'CSS',
    'DOM',
    'GPT',
    'GPU',
    'GraphQL',
    'HTML',
    'HTTP',
    'HTTPS',
    'IDE',
    'JS',
    'JSON',
    'JSX',
    'JWT',
    'OAuth',
    'REST',
    'SEO',
    'SQL',
    'SSR',
    'TS',
    'UI',
    'URL',
    'UX',
    'WebSocket',
    'YAML',
    'GitHub',
    'Git',
    'Sanity',
    'Prettier',
    'EditorConfig',
    'Astro',
    'Tailwind',
    'TypeScript',
    'JavaScript',
    'Node',
    'OpenAI',
    'Google',
    'BigQuery',
    'Snowplow',
    'Cloudflare',
    'Sentry',
    'Renovate',
    'Vitest',
    'Playwright',
    'ESLint',
    'Docker',
    'Kubernetes',
    'Supermetrics',
    'Bejamas',
    'VWO',
];

const ALLOWLIST = new Set(TITLE_ALLOWLIST);

const DESCRIPTION_MIN = 70;
const DESCRIPTION_MAX = 160;
const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const POSTS_DIR = fileURLToPath(
    new URL('../../src/content/posts', import.meta.url),
);

function main() {
    const args = process.argv.slice(2);
    const useJson = args.includes('--json');
    const filePaths = args.filter((a) => !a.startsWith('--'));

    const files = filePaths.length > 0 ? filePaths : listAllPosts();

    if (files.length === 0) {
        console.error(`No markdown posts found in ${POSTS_DIR}`);
        process.exit(1);
    }

    const errors = [];
    for (const file of files) {
        errors.push(...validateFile(file));
    }

    if (errors.length > 0) {
        if (useJson) {
            console.log(JSON.stringify({ valid: false, errors }));
        } else {
            console.error(
                `\u2716 Found ${errors.length} issue(s) in content frontmatter:\n`,
            );
            for (const err of errors) {
                console.error(`  ${err.file}: ${err.rule}: ${err.message}`);
            }
            console.error(
                '\nFix these issues and re-run validation before publishing.',
            );
        }
        process.exit(1);
    }

    if (useJson) {
        console.log(JSON.stringify({ valid: true, errors: [] }));
    } else {
        console.log(
            `\u2714 All content frontmatter passes validation (${files.length} file(s)).`,
        );
    }
    process.exit(0);
}

function listAllPosts() {
    if (!existsSync(POSTS_DIR)) return [];
    return readdirSync(POSTS_DIR)
        .filter((name) => extname(name) === '.md')
        .sort()
        .map((name) => join(POSTS_DIR, name));
}

function validateFile(file) {
    const findings = [];
    const add = (rule, message) => findings.push({ file, rule, message });

    let content;
    try {
        content = readFileSync(file, 'utf-8');
    } catch {
        add('read-error', 'could not read file');
        return findings;
    }

    const frontmatter = parseFrontmatter(content);
    if (frontmatter === null) {
        add(
            'frontmatter',
            'missing or unterminated frontmatter block (expected `---` ... `---` at the top of the file)',
        );
        return findings;
    }

    const title = readScalar(frontmatter, 'title');
    const description = readScalar(frontmatter, 'description');
    const pubDate = readScalar(frontmatter, 'pubDate');
    const author = readScalar(frontmatter, 'author');
    const isDraft = readBoolean(frontmatter, 'draft');
    const isAiGenerated = readBoolean(frontmatter, 'aiGeneratedContent');
    const tags = readTags(frontmatter);

    // 1. Sentence-case title
    if (!title) {
        add('title-sentence-case', 'title is missing');
    } else {
        for (const word of findTitleCaseViolations(title)) {
            add(
                'title-sentence-case',
                `"${word}" should be lowercase in a sentence-case title (extend TITLE_ALLOWLIST if it is a proper noun)`,
            );
        }
    }

    // 2. Description length, measured in characters
    if (!description) {
        add(
            'description-length',
            `description is missing (expected ${DESCRIPTION_MIN}-${DESCRIPTION_MAX} characters)`,
        );
    } else if (description.length < DESCRIPTION_MIN) {
        add(
            'description-length',
            `description is ${description.length} characters, expected at least ${DESCRIPTION_MIN}`,
        );
    } else if (description.length > DESCRIPTION_MAX) {
        add(
            'description-length',
            `description is ${description.length} characters, expected at most ${DESCRIPTION_MAX}`,
        );
    }

    // 3. Tags: lowercase kebab-case, no duplicates
    if (tags) {
        const seen = new Set();
        for (const tag of tags) {
            if (!KEBAB_CASE.test(tag)) {
                add('tags-format', `tag "${tag}" is not lowercase kebab-case`);
            }
            if (seen.has(tag)) {
                add('tags-format', `tag "${tag}" is duplicated`);
            }
            seen.add(tag);
        }
    }

    // 4. pubDate must not be in the future, unless the post is a draft
    if (!pubDate) {
        add(
            'pubdate-future',
            'pubDate is missing (expected a YYYY-MM-DD date)',
        );
    } else {
        const time = parseDateOnly(pubDate);
        if (time === null) {
            add(
                'pubdate-future',
                `pubDate "${pubDate}" is not a valid YYYY-MM-DD date`,
            );
        } else if (!isDraft && time > Date.now()) {
            add(
                'pubdate-future',
                `pubDate "${pubDate}" is in the future (set draft: true while it is unreleased)`,
            );
        }
    }

    // 5. AI-generated posts must name an author
    if (isAiGenerated && !author) {
        add('ai-author', 'author is required when aiGeneratedContent is true');
    }

    return findings;
}

function parseFrontmatter(content) {
    const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);

    if (lines.length === 0 || lines[0].trim() !== '---') return null;

    for (let i = 1; i < lines.length; i++) {
        if (lines[i].trim() === '---') return lines.slice(1, i);
    }

    return null;
}

function readScalar(frontmatter, key) {
    const pattern = new RegExp(`^${key}:\\s*(.*)$`);

    for (const line of frontmatter) {
        const match = line.match(pattern);
        if (match) return unquote(match[1].trim());
    }

    return undefined;
}

function readBoolean(frontmatter, key) {
    const value = readScalar(frontmatter, key);
    return value !== undefined && value.toLowerCase() === 'true';
}

function readTags(frontmatter) {
    for (let i = 0; i < frontmatter.length; i++) {
        const match = frontmatter[i].match(/^tags:\s*(.*)$/);
        if (!match) continue;

        const inline = match[1].trim();

        // tags: [a, b]
        if (inline.startsWith('[')) {
            return inline
                .replace(/^\[/, '')
                .replace(/\]\s*$/, '')
                .split(',')
                .map((tag) => unquote(tag.trim()))
                .filter(Boolean);
        }

        // tags:\n  - a\n  - b
        const tags = [];
        for (let j = i + 1; j < frontmatter.length; j++) {
            const item = frontmatter[j].match(/^\s*-\s+(.*)$/);
            if (!item) break;
            const tag = unquote(item[1].trim());
            if (tag) tags.push(tag);
        }

        return tags;
    }

    return undefined;
}

function unquote(value) {
    if (value.length >= 2) {
        const first = value[0];
        const last = value[value.length - 1];
        if ((first === '"' || first === "'") && first === last) {
            return value.slice(1, -1).trim();
        }
    }

    return value;
}

function findTitleCaseViolations(title) {
    // A title that opens a quoted phrase keeps the casing of the quotation.
    if (/^["'\u2018\u201C]/.test(title)) return [];

    const violations = [];

    for (const raw of title.split(/\s+/).slice(1)) {
        const word = raw
            .replace(/^[("'\[\u2018\u201C]+/, '')
            .replace(/[)"\]\u2019\u201D.,:;!?\u2026\u2014\u2013-]+$/, '');

        if (!word) continue;
        if (isAllowlistedWord(word)) continue;
        if (word !== word.toLowerCase()) violations.push(word);
    }

    return violations;
}

function isAllowlistedWord(word) {
    if (ALLOWLIST.has(word)) return true;

    // `LLM-driven`, `AI/coding`: allow when every part is known or lowercase
    return word
        .split(/[-/]/)
        .every(
            (part) =>
                !part || ALLOWLIST.has(part) || part === part.toLowerCase(),
        );
}

function parseDateOnly(value) {
    const match = value.match(DATE_ONLY);
    if (!match) return null;

    const [, year, month, day] = match;
    const time = Date.UTC(Number(year), Number(month) - 1, Number(day));

    // Reject impossible calendar days such as 2025-02-31
    const date = new Date(time);
    if (
        date.getUTCFullYear() !== Number(year) ||
        date.getUTCMonth() !== Number(month) - 1 ||
        date.getUTCDate() !== Number(day)
    ) {
        return null;
    }

    return time;
}

main();
