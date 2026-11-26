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
    mutationFn: () =>
      item.is_archived
        ? ItemsService.unarchiveItem({ id: item.id })
        : ItemsService.archiveItem({ id: item.id }),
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
      queryClient.invalidateQueries({ queryKey: ["items"] })
    },
  })

  return (
    <DropdownMenuItem
      disabled={mutation.isPending}
      onSelect={(e) => e.preventDefault()}
      onClick={() => mutation.mutate()}
    >
      {item.is_archived ? <ArchiveRestore /> : <Archive />}
      {item.is_archived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ToggleArchiveItem
