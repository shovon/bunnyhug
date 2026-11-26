import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore } from "lucide-react"

import { ItemsService, type ItemPublic } from "@/client"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

interface ArchiveItemProps {
  item: ItemPublic
  onSuccess: () => void
}

const ArchiveItem = ({ item, onSuccess }: ArchiveItemProps) => {
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const mutation = useMutation({
    mutationFn: (current: ItemPublic) =>
      current.is_archived
        ? ItemsService.unarchiveItem({ id: current.id })
        : ItemsService.archiveItem({ id: current.id }),
    onSuccess: (updated) => {
      showSuccessToast(
        updated.is_archived
          ? "The item was archived"
          : "The item was unarchived",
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
      onSelect={(e) => e.preventDefault()}
      onClick={() => mutation.mutate(item)}
    >
      {item.is_archived ? <ArchiveRestore /> : <Archive />}
      {item.is_archived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ArchiveItem
