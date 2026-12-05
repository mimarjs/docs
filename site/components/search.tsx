'use client'
import { useStaticSearch } from 'fumadocs-core/search/client'
import {
    SearchDialog,
    SearchDialogClose,
    SearchDialogContent,
    SearchDialogHeader,
    SearchDialogIcon,
    SearchDialogInput,
    SearchDialogList,
    SearchDialogOverlay,
    type SharedProps,
} from 'fumadocs-ui/components/dialog/search'
import { basePath } from '@/lib/shared'

/** Search over an index built with the site: no server and no third party. */
export default function DefaultSearchDialog(props: SharedProps) {
    const search = useStaticSearch({ from: `${basePath}/api/search` })

    return (
        <SearchDialog {...search} {...props}>
            <SearchDialogOverlay />
            <SearchDialogContent>
                <SearchDialogHeader>
                    <SearchDialogIcon />
                    <SearchDialogInput />
                    <SearchDialogClose />
                </SearchDialogHeader>
                <SearchDialogList />
            </SearchDialogContent>
        </SearchDialog>
    )
}
