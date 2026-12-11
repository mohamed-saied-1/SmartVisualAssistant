interface Props {
  text: string;
  sentenceStart: number;
  sentenceEnd: number;
  wordStart: number;
  wordEnd: number;
}

/** Text with the spoken sentence softly lit and the current word highlighted (karaoke style). */
export function HighlightedText({ text, sentenceStart, sentenceEnd, wordStart, wordEnd }: Props) {
  const hasSentence = sentenceStart >= 0 && sentenceEnd > sentenceStart;
  const hasWord = wordStart >= 0 && wordEnd > wordStart && wordEnd <= text.length;
  if (!hasSentence && !hasWord) return <>{text}</>;
  const sStart = hasSentence ? sentenceStart : 0;
  const sEnd = hasSentence ? Math.min(sentenceEnd, text.length) : text.length;
  const inSentence = (a: number, b: number) => text.slice(Math.max(a, sStart), Math.min(b, sEnd));
  const w0 = hasWord ? Math.max(wordStart, sStart) : sEnd;
  const w1 = hasWord ? Math.min(wordEnd, sEnd) : sEnd;
  return (
    <>
      {text.slice(0, sStart)}
      <span className="hl-sentence">
        {inSentence(sStart, w0)}
        {hasWord && w1 > w0 && <mark className="hl-word">{text.slice(w0, w1)}</mark>}
        {inSentence(w1, sEnd)}
      </span>
      {text.slice(sEnd)}
    </>
  );
}
