import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore } from "lucide-react"

import { type ItemPublic, ItemsService } from "@/client"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

interface ArchiveItemProps {
  item: ItemPublic
}

const ArchiveItem = ({ item }: ArchiveItemProps) => {
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()
  const isArchived = item.archived === true

  const mutation = useMutation({
    mutationFn: () =>
      isArchived
        ? ItemsService.unarchiveItem({ id: item.id })
        : ItemsService.archiveItem({ id: item.id }),
    onSuccess: () => {
      showSuccessToast(
        isArchived
          ? "The item was unarchived successfully"
          : "The item was archived successfully",
      )
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] })
    },
  })

  return (
    <DropdownMenuItem
      disabled={mutation.isPending}
      onSelect={() => mutation.mutate()}
    >
      {isArchived ? <ArchiveRestore /> : <Archive />}
      {isArchived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ArchiveItem
