import { useRouter } from 'expo-router';
import { useAct } from '../api/hooks';
import { api, useOnline } from '../api/session';
import { Ask } from '../ui/Ask';
import { useToast } from '../ui/Toast';

export function DeleteAsk({ id, onClose }: { id: string; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const remove = useAct(() => api.write('DELETE', `/api/invoices/${id}`), {
    done: () => {
      onClose();
      router.dismissTo('/receive');
      toast.show('invoice 지움');
    },
  });
  return (
    <Ask title="invoice를 지울까요?" yes="지우기" tone="warn" busy={remove.isPending} disabled={!online} onYes={() => remove.mutate(undefined)} onClose={onClose}>
      찍은 사진과 확인한 것이 다 없어져요. 재고는 그대로예요.
    </Ask>
  );
}
