import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore } from "lucide-react"

import { ItemsService } from "@/client"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

interface ArchiveItemProps {
  id: string
  isArchived: boolean
  onSuccess: () => void
}

const ArchiveItem = ({ id, isArchived, onSuccess }: ArchiveItemProps) => {
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const mutation = useMutation({
    mutationFn: () =>
      isArchived
        ? ItemsService.unarchiveItem({ id })
        : ItemsService.archiveItem({ id }),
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
      onSelect={() => mutation.mutate()}
    >
      {isArchived ? <ArchiveRestore /> : <Archive />}
      {isArchived ? "Unarchive Item" : "Archive Item"}
    </DropdownMenuItem>
  )
}

export default ArchiveItem
