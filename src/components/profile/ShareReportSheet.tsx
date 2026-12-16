import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, Share } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '../ui/sheet';
import { Button } from '../ui/button';
import { Skeleton } from '../ui/skeleton';
import { Switch } from '../ui/switch';
import { workoutReportText, type ReportExercise } from '../../lib/workoutReport';
import { renderWorkoutReportImage } from '../../lib/workoutReportImage';

interface ShareReportSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  date: string;
  stats: readonly { label: string; value: string }[];
  exercises: readonly ReportExercise[];
}

/**
 * Previews the picture of a finished workout, then hands it to the phone's
 * share menu. It is drawn before the tap because iOS only opens that menu
 * straight from one. Nothing is uploaded.
 */
export function ShareReportSheet({ open, onOpenChange, name, date, stats, exercises }: ShareReportSheetProps) {
  const [includeNotes, setIncludeNotes] = useState(true);
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const hasNotes = exercises.some((e) => e.notes);

  // Callers rebuild these each render; redraw only when the content changes.
  const contentKey = JSON.stringify([name, date, stats, exercises, includeNotes]);
  const content = useMemo(
    () => ({ name, date, stats, exercises, includeNotes }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [contentKey],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url: string | undefined;
    setImage(null);
    setMessage(null);
    renderWorkoutReportImage(content)
      .then((blob) => {
        if (cancelled) return;
        const slug = content.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workout';
        url = URL.createObjectURL(blob);
        setImage({ file: new File([blob], `${slug}.png`, { type: 'image/png' }), url });
      })
      .catch((error) => {
        console.error('Error drawing workout picture:', error);
        if (!cancelled) setMessage("Couldn't make the picture. You can still copy the workout as text.");
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [open, content]);

  const canShareFile =
    !!image && typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [image.file] });

  const handleShare = async () => {
    if (!image) return;
    try {
      await navigator.share({ files: [image.file] });
    } catch (error) {
      // Closing the share menu rejects too; that isn't a failure.
      if ((error as DOMException)?.name === 'AbortError') return;
      console.error('Error sharing workout picture:', error);
      setMessage("Couldn't open the share menu. Try again, or copy it as text.");
    }
  };

  const handleSave = () => {
    if (!image) return;
    const link = document.createElement('a');
    link.href = image.url;
    link.download = image.file.name;
    link.click();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(workoutReportText(content, exercises, includeNotes));
      setMessage('Copied');
    } catch (error) {
      console.error('Error copying workout:', error);
      setMessage("Couldn't copy the workout.");
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="mx-auto max-w-lg">
        <SheetTitle className="text-title">Share workout</SheetTitle>
        <SheetDescription>This is the picture people will see.</SheetDescription>

        <div className="mt-4 max-h-[42vh] overflow-y-auto rounded-2xl bg-surface p-3">
          {image ? (
            <img src={image.url} alt={`${name} workout summary`} className="mx-auto w-full max-w-[280px] rounded-xl" />
          ) : (
            !message && <Skeleton className="mx-auto h-64 w-full max-w-[280px] rounded-xl" />
          )}
        </div>

        {hasNotes && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <span id="share-notes-label" className="text-body-sm font-semibold text-ink">Include exercise notes</span>
            <Switch checked={includeNotes} onCheckedChange={setIncludeNotes} aria-labelledby="share-notes-label" />
          </div>
        )}

        <p role="status" className="mt-3 min-h-5 text-body-sm text-ink-muted">{message}</p>

        <div className="mt-2 flex flex-col gap-2">
          {canShareFile ? (
            <Button size="xl" onClick={handleShare}>
              <Share className="h-5 w-5" aria-hidden="true" />
              Share picture
            </Button>
          ) : (
            <Button size="xl" onClick={handleSave} disabled={!image}>
              <Download className="h-5 w-5" aria-hidden="true" />
              Save picture
            </Button>
          )}
          <Button variant="secondary" onClick={handleCopy}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            Copy as text
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
