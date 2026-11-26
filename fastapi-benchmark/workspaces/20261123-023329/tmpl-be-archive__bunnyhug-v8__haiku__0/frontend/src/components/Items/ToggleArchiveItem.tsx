import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore } from "lucide-react"

import { type ItemPublic, ItemsService } from "@/client"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

interface ToggleArchiveItemProps {
  item: ItemPublic
  onSuccess: () => void
}

const ToggleArchiveItem = ({ item, onSuccess }: ToggleArchiveItemProps) => {
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const mutation = useMutation({
    mutationFn: (id: string) =>
      item.is_archived
        ? ItemsService.unarchiveItem({ id })
        : ItemsService.archiveItem({ id }),
    onSuccess: () => {
      showSuccessToast(
        item.is_archived
          ? "The item was unarchived successfully"
          : "The item was archived successfully",
      )
      onSuccess()
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries()
    },
  })

  return (
    <DropdownMenuItem
      disabled={mutation.isPending}
      onSelect={() => mutation.mutate(item.id)}
    >
      {item.is_archived ? <ArchiveRestore /> : <Archive />}
      {item.is_archived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ToggleArchiveItem
