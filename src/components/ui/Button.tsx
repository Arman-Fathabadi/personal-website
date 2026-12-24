import styles from './Button.module.css';

type Kind = 'primary' | 'secondary';

export function buttonClass(kind: Kind = 'primary') {
  return `${styles.button} ${styles[kind]}`;
}

export function ButtonLink({ kind, ...props }: { kind?: Kind } & React.ComponentProps<'a'>) {
  return <a {...props} className={buttonClass(kind)} />;
}
