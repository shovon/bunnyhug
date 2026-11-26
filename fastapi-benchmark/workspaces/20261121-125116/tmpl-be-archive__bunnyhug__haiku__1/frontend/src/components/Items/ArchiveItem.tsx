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
  const isArchived = item.is_archived === true

  const toggleArchive = (item: ItemPublic) =>
    isArchived
      ? ItemsService.unarchiveItem({ id: item.id })
      : ItemsService.archiveItem({ id: item.id })

  const mutation = useMutation({
    mutationFn: toggleArchive,
    onSuccess: () => {
      showSuccessToast(
        isArchived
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
      onSelect={(e) => {
        e.preventDefault()
        mutation.mutate(item)
      }}
    >
      {isArchived ? <ArchiveRestore /> : <Archive />}
      {isArchived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ArchiveItem
