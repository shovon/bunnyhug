import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore, EllipsisVertical } from "lucide-react"
import { useState } from "react"

import { ItemsService, type ItemPublic } from "@/client"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"
import DeleteItem from "../Items/DeleteItem"
import EditItem from "../Items/EditItem"

interface ItemActionsMenuProps {
  item: ItemPublic
}

export const ItemActionsMenu = ({ item }: ItemActionsMenuProps) => {
  const [open, setOpen] = useState(false)
  const queryClient = useQueryClient()
  const { showSuccessToast, showErrorToast } = useCustomToast()

  const archiveMutation = useMutation({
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
      setOpen(false)
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries()
    },
  })

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon">
          <EllipsisVertical />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <EditItem item={item} onSuccess={() => setOpen(false)} />
        <DropdownMenuItem
          disabled={archiveMutation.isPending}
          onSelect={(e) => {
            e.preventDefault()
            archiveMutation.mutate()
          }}
        >
          {item.is_archived ? <ArchiveRestore /> : <Archive />}
          {item.is_archived ? "Unarchive Item" : "Archive Item"}
        </DropdownMenuItem>
        <DeleteItem id={item.id} onSuccess={() => setOpen(false)} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
