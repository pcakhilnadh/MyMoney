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
  title: 'Expense Tracker with MCP for Claude, ChatGPT or Muse | MyTracker',
  description:
    'MyTracker is an expense tracker with a built-in MCP server. Let Claude, ChatGPT or Muse answer questions about your spending, log expenses for you to review and log your meals.',
  heading: 'Connect your AI assistant to MyTracker',
  intro:
    'MyTracker is a personal expense tracker and budget app with a built-in MCP server. Your AI assistant can answer questions about your spending, income and budgets, suggest transactions for you to review, and log your meals from your words or a photo.',
  /** What people search for. Only what is true of the app. */
  keywords: [
    'expense tracker with MCP',
    'MCP expense tracker',
    'budget app with MCP server',
    'personal finance MCP server',
    'AI expense tracker',
    'expense tracker for Claude',
    'expense tracker for ChatGPT',
    'expense tracker for Muse',
    'track expenses from email with AI',
    'remote MCP server for personal finance',
  ],
  features: [
    'Track expenses, income, refunds and transfers',
    'Monthly and yearly budgets by category',
    'Built-in remote MCP server with OAuth sign-in',
    'Ask an AI assistant about your spending and budget',
    'AI assistants suggest transactions, and you confirm each one',
    'AI assistants can remind you of payments due and what else waits in the app',
    'Log meals with calories by telling your AI assistant or sending it a photo',
    'Works offline',
  ],
}

export const QUESTIONS: { question: string; answer: string }[] = [
  {
    question: 'What is an expense tracker with MCP?',
    answer:
      'MCP (Model Context Protocol) is an open standard that lets AI assistants use other apps. An expense tracker with MCP, like MyTracker, lets your assistant look up your spending and suggest new transactions from a chat.',
  },
  {
    question: 'Which AI assistants work with MyTracker?',
    answer:
      'Claude, Claude Code, ChatGPT, Muse and any other assistant that can use a remote MCP server with OAuth.',
  },
  {
    question: 'Can AI log my expenses from email?',
    answer:
      'Yes, if your assistant can read your email. It finds payments in messages from your bank, UPI app or shops and suggests them to MyTracker. MyTracker itself never reads your email.',
  },
  {
    question: 'Can AI log my meals from a photo?',
    answer:
      'Yes. Tell your assistant what you ate or send it a photo. It works out the foods and calories and adds them to your food diary. The photo stays with your assistant: MyTracker gets only the names and numbers.',
  },
  {
    question: 'Can an AI assistant change my data on its own?',
    answer:
      'Not your money: every transaction it wants to add or change waits in Review until you confirm it. Meals go straight into your food diary, marked as added by AI, and you get a notification. It can’t delete anything.',
  },
]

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
    title: 'Meals',
    questions: ['I had two eggs and toast for breakfast. Log it.', 'Log this photo as my lunch.'],
  },
  {
    title: 'Reminders',
    questions: [
      'Is anything waiting for me in MyTracker?',
      'Every evening, remind me of what is waiting in MyTracker.',
    ],
  },
  {
    title: 'Suggestions for Review',
    questions: [
      'Add 250 for lunch today, paid from my bank account.',
      'Change yesterday’s taxi to 180.',
    ],
  },
]

export const PRIVACY =
  'Your assistant can see your account names, categories, personal transactions, budgets and notifications, such as payments due and invitations. What it reads goes to the company that runs it. No transaction changes until you confirm it. Meals you tell it about go straight into your food diary. You can disconnect at any time in your profile.'
