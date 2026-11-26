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
  const archived = Boolean(item.archived)

  const mutation = useMutation({
    mutationFn: () =>
      ItemsService.updateItem({
        id: item.id,
        requestBody: { archived: !archived },
      }),
    onSuccess: () => {
      showSuccessToast(
        archived ? "The item was unarchived" : "The item was archived",
      )
      onSuccess()
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] })
    },
  })

  const Icon = archived ? ArchiveRestore : Archive

  return (
    <DropdownMenuItem
      disabled={mutation.isPending}
      onSelect={(e) => e.preventDefault()}
      onClick={() => mutation.mutate()}
    >
      <Icon />
      {archived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ArchiveItem
