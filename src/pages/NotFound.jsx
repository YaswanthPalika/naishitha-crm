import { Button } from '@mantine/core';
import { Link } from 'react-router-dom';
import { IconMapOff } from '@tabler/icons-react';
import { Empty } from '../components/ui';

export default function NotFound() {
  return (
    <Empty icon={IconMapOff} title="Page not found" description="The page you are looking for does not exist.">
      <Button component={Link} to="/" mt="md">
        Back to dashboard
      </Button>
    </Empty>
  );
}
