import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore } from "lucide-react"

import { type ItemPublic, ItemsService } from "@/client"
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
  const nextArchived = !item.is_archived

  const mutation = useMutation({
    mutationFn: () =>
      ItemsService.updateItem({
        id: item.id,
        requestBody: { is_archived: nextArchived },
      }),
    onSuccess: () => {
      showSuccessToast(
        nextArchived ? "Item archived successfully" : "Item unarchived successfully",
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
      {nextArchived ? <Archive /> : <ArchiveRestore />}
      {nextArchived ? "Archive Item" : "Unarchive Item"}
    </DropdownMenuItem>
  )
}

export default ArchiveItem
