import { useEffect, useRef, useState } from 'react';
import {
  ActionIcon, Box, Button, FileButton, Group, Loader, Menu, Modal, Stack, Text, UnstyledButton,
} from '@mantine/core';
import { IconCamera, IconPhotoPlus, IconPlus, IconX } from '@tabler/icons-react';
import { PhotoImage } from './Photo';

const MAX_SIDE = 720;
const MAX_PHOTOS = 8;

/** Draws an image/video source onto a canvas, scaled down, and returns a compact JPEG data URL. */
function toDataUrl(source, width, height) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.72);
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      resolve(toDataUrl(img, img.naturalWidth, img.naturalHeight));
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read ${file.name}.`));
    };
    img.src = url;
  });
}

/** Live camera. Stays open so several photos can be taken in a row. */
function WebcamModal({ opened, onClose, onCapture, title, remaining }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState('starting'); // starting | ready | error
  const [error, setError] = useState('');
  const [taken, setTaken] = useState(0);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    if (!opened) return undefined;
    let stream;
    let cancelled = false;
    if (!navigator.mediaDevices) {
      setError('This browser cannot use the camera here (it needs https or localhost).');
      setStatus('error');
      return undefined;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        videoRef.current.srcObject = s;
        setStatus('ready');
      })
      .catch((e) => {
        setError(e?.name === 'NotAllowedError' ? 'Camera permission was denied. Allow it in the browser and try again.' : 'No camera found on this device.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      setStatus('starting');
      setTaken(0);
    };
  }, [opened]);

  const capture = () => {
    const v = videoRef.current;
    onCapture([toDataUrl(v, v.videoWidth, v.videoHeight)]);
    setTaken((n) => n + 1);
    setFlash(true);
    setTimeout(() => setFlash(false), 180);
    if (remaining <= 1) onClose();
  };

  return (
    <Modal opened={opened} onClose={onClose} title={title} size="lg" centered>
      <Box pos="relative" bg="dark.8" style={{ borderRadius: 8, overflow: 'hidden', aspectRatio: '4 / 3' }}>
        <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', display: status === 'ready' ? 'block' : 'none' }} />
        {flash && <Box pos="absolute" inset={0} bg="white" style={{ opacity: 0.6 }} />}
        {status !== 'ready' && (
          <Stack align="center" justify="center" h="100%" p="md" gap="xs">
            {status === 'starting' ? <Loader color="gray" /> : <Text c="gray.4" ta="center" size="sm">{error}</Text>}
          </Stack>
        )}
      </Box>
      <Group justify="space-between" mt="md">
        <Text size="sm" c="dimmed">{taken ? `${taken} photo${taken > 1 ? 's' : ''} taken` : 'Take as many as you need'}</Text>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>{taken ? 'Done' : 'Cancel'}</Button>
          <Button leftSection={<IconCamera size={16} />} onClick={capture} disabled={status !== 'ready' || remaining <= 0}>
            Take photo
          </Button>
        </Group>
      </Group>
    </Modal>
  );
}

/**
 * Several photos from uploads and/or the webcam. Value is an array of compressed JPEG data URLs.
 * Shows Upload / Webcam until the first photo, then thumbnails with an "Add" tile.
 */
// Thumbnail size: big enough to check the photo without opening it.
const THUMB_W = 140;
const THUMB_H = 110;

export function PhotoInput({ label = 'Photos', value = [], onChange, disabled = false, error: fieldError = null }) {
  const [camOpen, setCamOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const resetUpload = useRef(null);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const remaining = MAX_PHOTOS - value.length;
  const add = (urls) => onChange([...latest.current, ...urls].slice(0, MAX_PHOTOS));

  const onFiles = async (files) => {
    if (!files?.length) return;
    setError('');
    setBusy(true);
    try {
      add(await Promise.all(files.slice(0, remaining).map(fileToDataUrl)));
      if (files.length > remaining) setError(`Only ${MAX_PHOTOS} photos allowed.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      resetUpload.current?.();
    }
  };

  const upload = (render) => (
    <FileButton onChange={onFiles} accept="image/*" multiple resetRef={resetUpload}>
      {render}
    </FileButton>
  );

  const invalid = !!fieldError && value.length === 0;
  return (
    <div data-invalid={invalid || undefined} tabIndex={invalid ? -1 : undefined} className={invalid ? 'photo-error' : undefined} style={{ outline: 'none' }}>
      {label && (
        <Text size="sm" fw={500} mb={4}>
          {label}
          {value.length > 0 && <Text span size="xs" c="dimmed"> · {value.length}</Text>}
        </Text>
      )}

      {value.length === 0 && disabled ? (
        <Text size="xs" c="dimmed">No photos</Text>
      ) : value.length === 0 ? (
        <Group gap="xs" wrap="nowrap" grow>
          {upload((props) => (
            <Button {...props} variant="default" leftSection={busy ? <Loader size={14} /> : <IconPhotoPlus size={16} />}>
              Upload
            </Button>
          ))}
          <Button variant="default" leftSection={<IconCamera size={16} />} onClick={() => setCamOpen(true)}>
            Webcam
          </Button>
        </Group>
      ) : (
        // Photos in a row with a small round "+" right after the last one.
        <Group gap={10} align="center">
          {value.map((src, i) => (
            <Box key={src.slice(-24) + i} pos="relative" className="fade-in">
              <UnstyledButton onClick={() => setPreview(src)} aria-label={`View photo ${i + 1}`}>
                <PhotoImage src={src} alt="" w={THUMB_W} h={THUMB_H} radius="sm" fit="cover" style={{ border: '1px solid var(--mantine-color-default-border)' }} />
              </UnstyledButton>
              {!disabled && (
                <ActionIcon
                  className="photo-remove"
                  size={20}
                  radius="xl"
                  variant="filled"
                  color="red"
                  pos="absolute"
                  top={-8}
                  right={-8}
                  aria-label="Remove photo"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  <IconX size={12} stroke={3} />
                </ActionIcon>
              )}
            </Box>
          ))}
          {remaining > 0 && !disabled && (
            <Menu position="bottom-start" withinPortal keepMounted>
              <Menu.Target>
                <ActionIcon variant="light" color="gray" size={34} radius="xl" aria-label="Add another photo" loading={busy}>
                  <IconPlus size={18} stroke={2.2} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Label>Add another photo</Menu.Label>
                {upload((props) => (
                  <Menu.Item {...props} leftSection={<IconPhotoPlus size={16} />} closeMenuOnClick>
                    Upload
                  </Menu.Item>
                ))}
                <Menu.Item leftSection={<IconCamera size={16} />} onClick={() => setCamOpen(true)}>
                  Webcam
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          )}
        </Group>
      )}
      {error && <Text size="xs" c="red" mt={4}>{error}</Text>}
      {invalid && <Text size="xs" c="red" mt={4}>{fieldError}</Text>}

      <WebcamModal opened={camOpen} onClose={() => setCamOpen(false)} onCapture={add} title={label || 'Photo'} remaining={remaining} />
      <Modal opened={!!preview} onClose={() => setPreview(null)} size="lg" centered withCloseButton title={label || 'Photo'}>
        {preview && <PhotoImage src={preview} alt="" radius="sm" />}
      </Modal>
    </div>
  );
}
