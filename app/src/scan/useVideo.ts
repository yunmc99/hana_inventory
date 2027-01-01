import { type RefObject, useEffect, useState } from 'react';

/** Large, because the bars are only a small part of the picture. */
const WANTED: MediaStreamConstraints = { audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } };

export type Trouble = 'refused' | 'none';

/** Plays the phone's back camera in `video` while the screen is being looked at. */
export function useVideo(video: RefObject<HTMLVideoElement | null>, shown: boolean) {
  const [track, setTrack] = useState<MediaStreamTrack | null>(null);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const [tries, setTries] = useState(0);
  const [awake, setAwake] = useState(true);

  // A phone stops the picture when the app goes to the background and does not always start it again.
  useEffect(() => {
    const look = () => setAwake(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  useEffect(() => {
    if (!shown || !awake) return;
    let left = false;
    let stream: MediaStream | undefined;
    const open = async () => {
      // Browsers hide the camera from addresses that are not https.
      if (!navigator.mediaDevices?.getUserMedia) return setTrouble('none');
      try {
        stream = await navigator.mediaDevices.getUserMedia(WANTED);
      } catch (error) {
        if (!left) setTrouble((error as Error).name === 'NotFoundError' ? 'none' : 'refused');
        return;
      }
      if (left || !video.current) return stop();
      video.current.srcObject = stream;
      // Leaving the screen at this moment ends playing, which is no problem of the person's.
      video.current.play().catch(() => {});
      setTrouble(null);
      setTrack(stream.getVideoTracks()[0] ?? null);
    };
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    void open();
    return () => {
      left = true;
      stop();
      setTrack(null);
    };
  }, [shown, awake, tries]);

  return { track, trouble, again: () => setTries(tries + 1) };
}
