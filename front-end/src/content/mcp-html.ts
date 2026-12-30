import { PRIVACY, EXAMPLES, GUIDES, QUESTIONS, STEPS, MCP_ADDRESS, PAGE, SITE } from './mcp.ts'

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const rich = (text: string) => escape(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
const plain = (text: string) => text.replace(/\*\*/g, '')

function body(): string {
  const section = (title: string, content: string) =>
    `<section><h2>${escape(title)}</h2>${content}</section>`
  const list = (tag: 'ol' | 'ul', items: string[]) =>
    `<${tag}>${items.map((item) => `<li>${item}</li>`).join('')}</${tag}>`
  return [
    '<main class="mx-auto min-h-screen max-w-md space-y-5 px-5 pt-6 pb-16">',
    `<h1>${escape(PAGE.heading)}</h1><p>${escape(PAGE.intro)}</p>`,
    section(
      'Get started in 5 steps',
      list(
        'ol',
        STEPS.map(
          (step) =>
            `<h3>${escape(step.title)}</h3><p>${rich(step.text)}</p>` +
            (step.copy ? `<p><code>${escape(step.copy.text)}</code></p>` : ''),
        ),
      ),
    ),
    section('Address', `<p><code>${MCP_ADDRESS}</code></p>`),
    section(
      'How to connect',
      GUIDES.map(
        (guide) =>
          `<h3>${escape(guide.name)}</h3><p>${escape(guide.note)}</p>` +
          list(
            'ol',
            guide.steps.map(
              (step) =>
                rich(step.text) + (step.copy ? ` <code>${escape(step.copy.text)}</code>` : ''),
            ),
          ),
      ).join(''),
    ),
    section(
      'Examples',
      EXAMPLES.map(
        (group) =>
          `<h3>${escape(group.title)}</h3>` +
          list(
            'ul',
            group.questions.map((question) => `“${escape(question)}”`),
          ),
      ).join(''),
    ),
    section(
      'Common questions',
      QUESTIONS.map((q) => `<h3>${escape(q.question)}</h3><p>${escape(q.answer)}</p>`).join(''),
    ),
    `<p>${escape(PRIVACY)}</p>`,
    '<p><a href="/login">Open MyTracker</a> · <a href="/privacy">Privacy policy</a></p>',
    '</main>',
  ].join('')
}

/** The app's own page with this page's title, description and full text already in it. */
export function mcpHtml(index: string): string {
  const url = SITE + PAGE.path
  const about = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'MyTracker',
      url: SITE,
      applicationCategory: 'FinanceApplication',
      operatingSystem: 'Web, Android',
      description: PAGE.intro,
      keywords: PAGE.keywords.join(', '),
      featureList: PAGE.features,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: QUESTIONS.map((q) => ({
        '@type': 'Question',
        name: q.question,
        acceptedAnswer: { '@type': 'Answer', text: q.answer },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: PAGE.heading,
      description: PAGE.description,
      step: STEPS.map((step, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: step.title,
        text: plain(step.text) + (step.copy ? ` ${step.copy.text}` : ''),
      })),
    },
  ]
  const head = [
    `<title>${escape(PAGE.title)}</title>`,
    `<meta name="description" content="${escape(PAGE.description)}" />`,
    `<meta name="keywords" content="${escape(PAGE.keywords.join(', '))}" />`,
    '<meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />',
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="MyTracker" />',
    `<meta property="og:title" content="${escape(PAGE.title)}" />`,
    `<meta property="og:description" content="${escape(PAGE.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE}/icon-512.png" />`,
    '<meta property="og:image:alt" content="MyTracker" />',
    '<meta name="twitter:card" content="summary" />',
    `<script type="application/ld+json">${JSON.stringify(about).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
  const page = index
    .replace(/<meta\s+name="description"[^>]*>\s*/, '')
    .replace(/<title>[^<]*<\/title>/, () => head)
    .replace('<div id="root"></div>', () => `<div id="root">${body()}</div>`)
  if (!page.includes(head) || !page.includes('<h1>')) {
    throw new Error('index.html changed: the MCP page could not be written into it')
  }
  return page
}

/** The same page as plain text for AI assistants (llmstxt.org). */
export function llmsText(): string {
  return [
    '# MyTracker',
    `> ${PAGE.intro}`,
    `- App: ${SITE}\n- Connecting an AI assistant: ${SITE}${PAGE.path}\n- MCP server (Streamable HTTP, OAuth): ${MCP_ADDRESS}\n- Privacy policy: ${SITE}/privacy`,
    `## What it does\n\n${PAGE.features.map((f) => `- ${f}`).join('\n')}`,
    `## Get started\n\n${STEPS.map((s, i) => `${i + 1}. ${s.title}. ${plain(s.text)}${s.copy ? ` \`${s.copy.text}\`` : ''}`).join('\n')}`,
    `## How to connect\n\n${GUIDES.map(
      (guide) =>
        `### ${guide.name}\n\n${guide.note}\n\n${guide.steps
          .map((s, i) => `${i + 1}. ${plain(s.text)}${s.copy ? ` \`${s.copy.text}\`` : ''}`)
          .join('\n')}`,
    ).join('\n\n')}`,
    `## Examples\n\n${EXAMPLES.flatMap((g) => g.questions)
      .map((q) => `- ${q}`)
      .join('\n')}`,
    `## Common questions\n\n${QUESTIONS.map((q) => `### ${q.question}\n\n${q.answer}`).join('\n\n')}`,
    PRIVACY,
    '',
  ].join('\n\n')
}
