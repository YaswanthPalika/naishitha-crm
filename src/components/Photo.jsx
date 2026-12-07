import { useQuery } from '@tanstack/react-query';
import { Avatar, Image } from '@mantine/core';
import { fetchPhoto, isPhotoRef } from '../data/remote';

/**
 * Photo source ready for <img>. With the live database records hold "photo:<id>" and the picture
 * is loaded on demand (and kept for the session); demo data already holds the picture itself.
 */
export function usePhotoSrc(src) {
  const ref = isPhotoRef(src);
  const q = useQuery({ queryKey: ['photo', src], queryFn: () => fetchPhoto(src), enabled: ref, staleTime: Infinity, gcTime: Infinity });
  return ref ? q.data ?? undefined : src;
}

export function PhotoImage({ src, ...props }) {
  return <Image src={usePhotoSrc(src)} {...props} />;
}

export function PhotoAvatar({ src, ...props }) {
  return <Avatar src={usePhotoSrc(src)} {...props} />;
}

export function PhotoImg({ src, ...props }) {
  const s = usePhotoSrc(src);
  return s ? <img src={s} {...props} /> : null;
}
