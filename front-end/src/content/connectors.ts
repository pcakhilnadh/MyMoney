/**
 * Everything the public MCP Connectors page says. The page shows it, and the build also writes it
 * into plain HTML (see connectors-html.ts), because search engines and AI assistants often read a
 * page without running its scripts. **Bold** marks names of buttons and menus.
 */
export const SITE = 'https://mytracker.akhilnadhpc.in'
/** Always the live address: an assistant can only reach the public site. */
export const MCP_ADDRESS = `${SITE}/api/mcp`

export const PAGE = {
  path: '/connectors',
  title: 'Connect Claude, ChatGPT or Muse to your expense tracker | MyTracker MCP',
  description:
    'Connect Claude, ChatGPT or Muse to MyTracker with MCP. Ask about your spending and budget in a chat, and suggest expenses that you confirm before they are saved.',
  heading: 'Connect your AI assistant to MyTracker',
  intro:
    'MyTracker is a personal money tracker for expenses, income, transfers and budgets. Its MCP server lets an AI assistant such as Claude, ChatGPT or Muse answer questions about your spending and suggest transactions for you to review.',
}

export const HOW_IT_WORKS: { title: string; text: string }[] = [
  {
    title: 'Add MyTracker to your assistant',
    text: 'You paste one address, once. Claude and Muse call this a connector, and ChatGPT calls it a plugin.',
  },
  {
    title: 'Link your profile',
    text: 'You sign in with Google, so the assistant reaches your MyTracker profile and nobody else’s. It never sees your Google password.',
  },
  {
    title: 'Ask in your own words',
    text: 'The assistant asks MyTracker for what it needs and answers you in the chat. They talk through MCP (Model Context Protocol), a shared standard that lets AI assistants use other apps.',
  },
  {
    title: 'You decide what is saved',
    text: 'Anything it wants to add, change or delete waits in Review until you confirm it.',
  },
]

export interface Step {
  text: string
  /** Something to copy and paste. */
  copy?: { label: string; text: string }
}

export interface Guide {
  name: string
  note: string
  steps: Step[]
}

const APPROVE: Step = {
  text: 'Approve the connection, then sign in with the Google account you use for MyTracker.',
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

export const ABILITIES: string[] = [
  '**See** your payment account names, categories, personal transactions and budgets. Not group expenses, food or meals.',
  '**Suggest** adding, changing or deleting transactions. Nothing changes until you confirm it in the app under **Review**.',
  'What it reads goes to the company that runs it. You can disconnect it at any time on your Personal page.',
]
