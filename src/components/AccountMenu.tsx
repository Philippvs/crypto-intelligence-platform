import type * as React from 'react'
import { useState } from 'react'
import { Avatar, Divider, IconButton, Menu, MenuItem } from '@mui/material'

import { AccountEmail } from './AppShell.styles'

export type AccountMenuProps = {
  email: string
  exchangesActive: boolean
  chatGptActive: boolean
  onExchangesClick: () => void
  onChatGptClick: () => void
  onSignOutClick: () => void
}

export const AccountMenu: React.FunctionComponent<AccountMenuProps> = ({
  email,
  exchangesActive,
  chatGptActive,
  onExchangesClick,
  onChatGptClick,
  onSignOutClick,
}) => {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const open = anchor !== null
  const close = (): void => setAnchor(null)

  return (
    <>
      <IconButton
        type="button"
        aria-label={`Account menu for ${email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? 'account-menu' : undefined}
        onClick={(event) => setAnchor(event.currentTarget)}
        sx={{ flexShrink: 0, p: 0.75 }}
      >
        <Avatar
          sx={{
            width: 32,
            height: 32,
            fontSize: '0.95rem',
            fontWeight: 600,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
          }}
        >
          {email.charAt(0).toUpperCase()}
        </Avatar>
      </IconButton>
      <Menu
        id="account-menu"
        anchorEl={anchor}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 220 } } }}
      >
        <AccountEmail role="presentation" title={email} sx={{ display: 'block', px: 2, py: 1 }}>
          {email}
        </AccountEmail>
        <Divider />
        <MenuItem
          selected={exchangesActive}
          aria-current={exchangesActive ? 'page' : undefined}
          onClick={() => {
            close()
            onExchangesClick()
          }}
        >
          Exchanges
        </MenuItem>
        <MenuItem
          selected={chatGptActive}
          aria-current={chatGptActive ? 'page' : undefined}
          onClick={() => {
            close()
            onChatGptClick()
          }}
        >
          Connect ChatGPT
        </MenuItem>
        <MenuItem
          onClick={() => {
            close()
            onSignOutClick()
          }}
        >
          Sign out
        </MenuItem>
      </Menu>
    </>
  )
}
