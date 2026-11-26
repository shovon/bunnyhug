import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Archive, ArchiveRestore, EllipsisVertical } from "lucide-react"
import { useState } from "react"

import { type ItemPublic, ItemsService } from "@/client"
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
      ItemsService.updateItem({
        id: item.id,
        requestBody: { is_archived: !item.is_archived },
      }),
    onSuccess: () => {
      showSuccessToast(item.is_archived ? "Item unarchived" : "Item archived")
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["items"] })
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
          onSelect={() => archiveMutation.mutate()}
        >
          {item.is_archived ? <ArchiveRestore /> : <Archive />}
          {item.is_archived ? "Unarchive Item" : "Archive Item"}
        </DropdownMenuItem>
        <DeleteItem id={item.id} onSuccess={() => setOpen(false)} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
