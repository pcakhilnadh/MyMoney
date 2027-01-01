import { Page } from '@/components/Page'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { CONTACT_EMAIL, DEVELOPER_NAME, POLICY_UPDATED } from '@/lib/contact'

/** Public pages (no sign-in needed) that Google Play links to from the store listing. */
function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  const { user } = useAuth()
  return (
    <Page title={title} subtitle={`Updated ${POLICY_UPDATED}`} back={user ? '/personal' : '/login'}>
      <div className="space-y-5 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </Page>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  )
}

function Mail({ subject }: { subject?: string }) {
  const href = `mailto:${CONTACT_EMAIL}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`
  return (
    <a href={href} className="font-medium text-primary underline-offset-2 hover:underline">
      {CONTACT_EMAIL}
    </a>
  )
}

const DELETE_SUBJECT = 'Delete my MyTracker account'

export function PrivacyPolicy() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        MyTracker is made by {DEVELOPER_NAME}. This policy explains what the app collects, why, who
        can see it and how to have it deleted. It covers the website mytracker.akhilnadhpc.in and
        the MyTracker Android app, which opens the same website.
      </p>

      <Section title="What we collect">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-foreground">Your Google account basics</strong> when you sign in
            with Google: your Google account ID, email address, name and profile picture link.
          </li>
          <li>
            <strong className="text-foreground">What you enter</strong>: payment accounts,
            transactions, budgets, categories, shared expense groups and splits, your food diary and
            nutrition goals, and meal plans, kitchens, cravings and grocery lists.
          </li>
          <li>
            <strong className="text-foreground">Photos you choose to send</strong> to have a bill or
            a meal read automatically, and the text the reader sends back.
          </li>
          <li>
            <strong className="text-foreground">Session details</strong>: the type of device and
            browser you signed in from, and when, so you can see and end your active sessions.
          </li>
          <li>
            <strong className="text-foreground">Messages</strong> you post under Testimony &amp;
            feedback.
          </li>
          <li>
            <strong className="text-foreground">AI assistants you connect</strong>: the assistant’s
            name, when you connected it and last used it, the sign-in that links it to you, and the
            transactions it suggests.
          </li>
        </ul>
        <p>
          We do not collect your location, contacts, or advertising identifiers. There are no ads
          and no third-party analytics or tracking.
        </p>
      </Section>

      <Section title="How we use it">
        <p>
          Only to run MyTracker: to show and sync your data across your devices, to read the photos
          you send, to let an AI assistant you connect work with your data, to keep your account
          secure, and to answer you when you contact us. We do not sell your data or use it for
          advertising.
        </p>
      </Section>

      <Section title="Who can see it">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-foreground">People you share with</strong>: members of an
            expense group or kitchen you join see your first name and picture and what you add
            there.
          </li>
          <li>
            <strong className="text-foreground">Other MyTracker users</strong> see your first name
            and any message you post under Testimony &amp; feedback.
          </li>
          <li>
            <strong className="text-foreground">Service providers</strong> that run the app for us:
            Google (sign-in), our hosting and database providers, and the AI provider that reads the
            photos you send. They may use the data only to provide their service to us.
          </li>
          <li>
            <strong className="text-foreground">An AI assistant you connect</strong>, such as Claude
            or ChatGPT, as described below.
          </li>
          <li>When the law requires it.</li>
        </ul>
      </Section>

      <Section title="AI assistants you connect">
        <p>
          You can connect an AI assistant to MyTracker from the MCP Connector page. None is
          connected unless you add it, signed in to your account, and allow it.
        </p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong className="text-foreground">What it can see</strong>: the names and types of
            your payment accounts, your categories, your personal transactions, your budgets, the
            suggestions waiting for your review, and your notifications from every app. Those can
            name an account with a payment due and its amount, a group or kitchen you are invited
            to, the length of your food streak, and how much prep is left for tomorrow. It cannot
            see group expenses, your meals, or anything else in My Food or My Plate.
          </li>
          <li>
            <strong className="text-foreground">What it can do</strong>: suggest adding or changing
            a transaction, which changes nothing until you confirm it in the app, and add meals to
            your food diary. Meals count at once: they are marked with the assistant’s name, and the
            app tells you about them. It sends us the names, amounts and nutrition of the foods,
            never a photo. It cannot delete anything.
          </li>
          <li>
            <strong className="text-foreground">Where the data goes</strong>: what the assistant
            reads is sent to the company that runs it, which you chose. Its own terms and privacy
            policy apply to that data, including how long it is kept and whether it is used for
            training. We do not control this and cannot delete it for you.
          </li>
          <li>
            <strong className="text-foreground">Stopping</strong>: disconnect it in your profile at
            any time. It loses access at once. What it already suggested stays for you to review.
          </li>
        </ul>
      </Section>

      <Section title="Where it is kept and how it is protected">
        <p>
          Your data is saved on your device so the app works offline, and synced to our servers over
          an encrypted (HTTPS) connection. Your app sign-in tokens are stored only in hashed form,
          and the sign-ins of AI assistants you connect are stored encrypted. Photos you send for
          reading, and the reader’s replies, are kept on our servers so we can check and improve the
          results.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          For as long as your account exists. When you ask us to delete your account, we delete your
          data from our systems within 30 days. See{' '}
          <Link
            to="/delete-account"
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            Delete your account
          </Link>
          .
        </p>
      </Section>

      <Section title="Your choices">
        <p>
          You can view, change or delete what you entered in the app at any time. To get a copy of
          your data, or to have your account and all its data deleted, email <Mail />.
        </p>
      </Section>

      <Section title="Children">
        <p>MyTracker is meant for adults and is not directed at children under 18.</p>
      </Section>

      <Section title="Changes">
        <p>
          If this policy changes, we will update this page and its date. Significant changes will
          also be shown in the app.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions about privacy: <Mail />.
        </p>
      </Section>
    </LegalPage>
  )
}

export function DeleteAccount() {
  return (
    <LegalPage title="Delete your account">
      <p>
        You can ask for your MyTracker account and all its data to be deleted at any time, from the
        app or from this page.
      </p>

      <Section title="How to ask">
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Email <Mail subject={DELETE_SUBJECT} /> with the subject “{DELETE_SUBJECT}”.
          </li>
          <li>
            Send it from the Google account email you sign in to MyTracker with, so we can confirm
            the account is yours.
          </li>
          <li>We reply to confirm, and delete everything within 30 days.</li>
        </ol>
      </Section>

      <Section title="What is deleted">
        <p>
          Your account and everything linked to it: your Google account basics, payment accounts,
          transactions, budgets and categories, food diary and goals, the photos you sent and the
          reader’s replies, your sessions, the AI assistants you connected and what they suggested,
          your feedback messages, and what you added to shared groups and kitchens. Other members
          keep what they added themselves.
        </p>
      </Section>

      <Section title="What is kept">
        <p>
          Nothing that identifies you, unless the law requires us to keep it. The copy saved on your
          own phone or browser is removed when you sign out and clear the site’s data, or uninstall
          the app.
        </p>
      </Section>

      <p>
        Read the full{' '}
        <Link to="/privacy" className="font-medium text-primary underline-offset-2 hover:underline">
          privacy policy
        </Link>
        .
      </p>
    </LegalPage>
  )
}
