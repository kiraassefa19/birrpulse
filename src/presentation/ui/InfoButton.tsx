import { useState } from 'react';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { Sheet } from './Sheet';

export interface InfoContent {
  title: string;
  /** One paragraph, or several. Kept out of the screen until the user asks, so settings stay clean. */
  text: string | readonly string[];
}

/** The ⓘ button. Explanations live behind it instead of filling the screen with paragraphs. */
export function InfoButton({ title, text }: InfoContent) {
  const [open, setOpen] = useState(false);
  const paragraphs = typeof text === 'string' ? [text] : text;
  return (
    <>
      <IconButton icon="info" label={`About ${title}`} onPress={() => setOpen(true)} size={20} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={title}>
        {paragraphs.map((p, i) => (
          <AppText key={i} variant="body" color="muted">{p}</AppText>
        ))}
      </Sheet>
    </>
  );
}
