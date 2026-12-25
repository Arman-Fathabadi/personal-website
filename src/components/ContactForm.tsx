'use client';

import { useEffect, useRef, useState } from 'react';
import { site } from '@/data/site';
import styles from './Page.module.css';

type Field = 'name' | 'email' | 'message';
const CHECKS: Record<Field, (v: string) => string> = {
  name: (v) => (v ? '' : 'Add your name so I know who is writing.'),
  email: (v) => (!v ? 'Add your email so I can answer.' : /^\S+@\S+\.\S+$/.test(v) ? '' : 'That email looks incomplete. It should look like name@example.com.'),
  message: (v) => (v ? '' : 'Write a message first.'),
};

const NOTES = {
  sending: 'Sending your message.',
  sent: 'Your message is in my inbox. I’ll answer by email.',
  opened: `Your email app should be open with this message in it. If nothing happened, write to ${site.email}.`,
};

/** Sends the message to Arman's inbox, or opens the visitor's own email app while there is no key for that. */
export default function ContactForm() {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<'new' | 'failed' | keyof typeof NOTES>('new');
  const [mail, setMail] = useState('');
  const note = useRef<HTMLParagraphElement>(null);

  // On low screens the answer is below the button, out of sight.
  useEffect(() => {
    if (state !== 'new') note.current?.scrollIntoView({ block: 'nearest' });
  }, [state]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (state === 'sending') return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const value = (f: Field) => String(data.get(f) ?? '').trim();
    const found = Object.fromEntries((Object.keys(CHECKS) as Field[]).map((f) => [f, CHECKS[f](value(f))])) as Record<Field, string>;
    setErrors(found);
    const first = (Object.keys(found) as Field[]).find((f) => found[f]);
    if (first) {
      setState('new');
      return form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    }
    const subject = `Portfolio message from ${value('name')}`;
    const body = `${value('message')}\n\n${value('name')}\n${value('email')}`;
    const link = `mailto:${site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    if (!site.formKey) {
      setState('opened');
      window.location.href = link;
      return;
    }

    setMail(link);
    setState('sending');
    try {
      const answer = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: site.formKey,
          subject,
          name: value('name'),
          email: value('email'),
          message: value('message'),
          botcheck: data.has('botcheck'),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!(await answer.json()).success) throw new Error('Not sent');
      form.reset();
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  const field = (name: Field, label: string, input: React.ReactNode) => (
    <div className={styles.field}>
      <label htmlFor={name}>{label}</label>
      {input}
      {errors[name] && (
        <p id={`${name}-error`} className={styles.error}>
          {errors[name]}
        </p>
      )}
    </div>
  );
  const shared = (name: Field) => ({
    id: name,
    name,
    required: true,
    'aria-invalid': Boolean(errors[name]),
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
    onChange: () => errors[name] && setErrors({ ...errors, [name]: '' }),
  });

  return (
    <form onSubmit={submit} noValidate className={styles.form}>
      {field('name', 'Your name', <input {...shared('name')} type="text" autoComplete="name" />)}
      {field('email', 'Your email', <input {...shared('email')} type="email" autoComplete="email" />)}
      {field('message', 'Message', <textarea {...shared('message')} rows={4} />)}
      {/* Nobody sees this box, so only programs that fill in everything tick it. */}
      <input type="checkbox" name="botcheck" tabIndex={-1} hidden />
      <button type="submit" className={styles.submit} aria-disabled={state === 'sending'}>
        {site.formKey ? 'Send message' : 'Write this email'}
      </button>
      <p ref={note} role="status" className={styles.note}>
        {state === 'new' && (site.formKey ? 'It goes straight to my inbox.' : 'This opens your email app with the message ready to send.')}
        {state === 'failed' && (
          <>
            Your message wasn’t sent, but it’s still here. Try again, or{' '}
            <a href={mail} className={styles.inline}>
              send it from your email app
            </a>
            .
          </>
        )}
        {state !== 'new' && state !== 'failed' && NOTES[state]}
      </p>
    </form>
  );
}
