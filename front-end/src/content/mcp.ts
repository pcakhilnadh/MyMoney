/**
 * Everything the public MCP page says. The page shows it, and the build also writes it
 * into plain HTML (see mcp-html.ts), because search engines and AI assistants often read a
 * page without running its scripts. **Bold** marks names of buttons and menus.
 */
export const SITE = 'https://mytracker.akhilnadhpc.in'
/** Always the live address: an assistant can only reach the public site. */
export const MCP_ADDRESS = `${SITE}/api/mcp`

export const PAGE = {
  path: '/mcp',
  title: 'MyTracker MCP: Connect Claude, ChatGPT or Muse to your expenses',
  description:
    'Connect Claude, ChatGPT or Muse to the MyTracker expense tracker with MCP. Ask about your spending and budget, and let your AI assistant log expenses from email for you to review.',
  heading: 'Connect your AI assistant to MyTracker',
  intro:
    'MyTracker is a personal money tracker for expenses, income, transfers and budgets. With the MyTracker MCP server, your AI assistant can answer questions about your spending and suggest transactions for you to review.',
}

/** Something to copy and paste. */
interface Copy {
  label: string
  text: string
}

export interface Step {
  text: string
  copy?: Copy
}

export const STEPS: { title: string; text: string; copy?: Copy }[] = [
  {
    title: 'Open your AI assistant',
    text: 'Claude, ChatGPT, Muse or any other that works with MCP.',
  },
  {
    title: 'Ask it to connect to MyTracker MCP',
    text: 'Send it this message. If it can’t connect from the chat, add the address in its settings: see **How to connect** below.',
    copy: { label: 'Copy connect message', text: `Connect to MyTracker MCP: ${MCP_ADDRESS}` },
  },
  {
    title: 'Complete the authorization',
    text: 'Check the account and what is shared, then choose **Allow**. If you aren’t signed in to MyTracker in that browser, sign in with Google when asked.',
  },
  {
    title: 'Ask for a summary of your spending',
    text: 'Your assistant reads your transactions and answers in the chat.',
    copy: {
      label: 'Copy summary message',
      text: 'Summarize my spending this month from MyTracker.',
    },
  },
  {
    title: 'Optional: log your email transactions every day',
    text: 'If your assistant can read your email and run scheduled tasks, ask it to do this every midnight. Everything it finds waits in **Review** until you confirm it.',
    copy: {
      label: 'Copy daily task',
      text: 'Every day at midnight, go through my email from the past day and find my spending, income, refunds and transfers between my own accounts. Suggest each one to MyTracker once, and skip any that are already recorded.',
    },
  },
]

export interface Guide {
  name: string
  note: string
  steps: Step[]
}

const APPROVE: Step = {
  text: 'Choose **Allow**. Sign in with the Google account you use for MyTracker if asked.',
}

export const GUIDES: Guide[] = [
  {
    name: 'Claude',
    note: 'Web, desktop and mobile. The free plan allows one connector.',
    steps: [
      { text: 'In Claude, open **Customize → Connectors**.' },
      { text: 'Choose **Add**, then **Add custom connector**.' },
      { text: 'Name it MyTracker, paste the address above and add it, then choose **Connect**.' },
      APPROVE,
    ],
  },
  {
    name: 'ChatGPT',
    note: 'Paid plans, on the web. At work or school, an admin may need to add it.',
    steps: [
      { text: 'In ChatGPT on the web, open **Plugins**.' },
      { text: 'Choose **+**, then **Add custom MCP server**.' },
      { text: 'Name it MyTracker, paste the address above and choose **OAuth** for signing in.' },
      { text: 'Accept the warning and choose **Create as a plugin**.' },
      APPROVE,
    ],
  },
  {
    name: 'Muse',
    note: 'Meta’s assistant. This is new there, so it may not work for everyone.',
    steps: [
      {
        text: 'Send Muse this message in a chat:',
        copy: {
          label: 'Copy message for Muse',
          text: `Add a custom connector called MyTracker for the MCP server at ${MCP_ADDRESS}. It signs in with OAuth.`,
        },
      },
      { text: 'Open the sign-in link it gives you.' },
      APPROVE,
    ],
  },
  {
    name: 'Claude Code',
    note: 'In a terminal',
    steps: [
      {
        text: 'Run this command:',
        copy: {
          label: 'Copy command',
          text: `claude mcp add --scope user --transport http mytracker ${MCP_ADDRESS}`,
        },
      },
      { text: 'Start Claude Code, enter **/mcp**, and choose mytracker to sign in.' },
      APPROVE,
    ],
  },
  {
    name: 'Another assistant',
    note: 'Any that can use a remote MCP server',
    steps: [
      {
        text: 'In its settings, look for **connectors**, **MCP servers** or **custom tools**.',
      },
      { text: 'Add a remote server and paste the address above. If it asks, choose OAuth.' },
      APPROVE,
    ],
  },
]

export const EXAMPLES: { title: string; questions: string[] }[] = [
  {
    title: 'Transactions',
    questions: ['What did I spend last week?', 'Show my refunds and transfers from November.'],
  },
  {
    title: 'Budget and allocation',
    questions: [
      'How much can I still spend today?',
      'How much of my food budget is left this month?',
      'How is my budget allocated this year?',
    ],
  },
  {
    title: 'Suggestions for Review',
    questions: [
      'Add 250 for lunch today, paid from my bank account.',
      'Change yesterday’s taxi to 180.',
      'Delete the duplicate electricity bill.',
    ],
  },
]

export const PRIVACY =
  'Your assistant can see your account names, categories, personal transactions and budgets. What it reads goes to the company that runs it. Nothing in MyTracker changes until you confirm it, and you can disconnect at any time on your Personal page.'
