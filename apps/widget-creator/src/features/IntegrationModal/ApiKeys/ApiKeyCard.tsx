import { useEffect, useState } from 'react';
import { CheckW700 as Check } from '@material-symbols-svg/react-rounded/icons/check';
import { DeleteW700 as Delete } from '@material-symbols-svg/react-rounded/icons/delete';
import { EditSquareW700 as Edit } from '@material-symbols-svg/react-rounded/icons/edit-square';
import { ContentCopyW700 as Copy } from '@material-symbols-svg/react-rounded/icons/content-copy';

import { Button } from '@/uikit/Button';
import { useDeleteApiKey } from '@/api/hooks';
import { copyToClipboard } from '@/utils/copyToClipboard';
import type { ApiKey } from '@/api/types';
import {
  getPercentFromBasisPoints,
  getSimpleValueBasedFee,
  maskApiKey,
} from '../utils';

type Props = {
  apiKey: ApiKey;
  onClickFees: (apiKey: ApiKey) => void;
  onKeyRemoved?: (apiKey: string) => void;
};

const formatDate = (dateString: string) => {
  const date = new Date(dateString);

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

export const ApiKeyCard = ({ apiKey, onClickFees, onKeyRemoved }: Props) => {
  const [isCopied, setIsCopied] = useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  const { mutate: deleteApiKey, status: deleteApiKeyStatus } = useDeleteApiKey(
    apiKey.apiKey,
  );

  const handleCopy = async () => {
    await copyToClipboard(apiKey.apiKey);
    setTimeout(() => setIsCopied(false), 2000);
    setIsCopied(true);
  };

  const valueBasedFee = getSimpleValueBasedFee(apiKey.feeRules);

  useEffect(() => {
    if (deleteApiKeyStatus === 'success') {
      onKeyRemoved?.(apiKey.apiKey);
    }
  }, [deleteApiKeyStatus]);

  return (
    <div className="relative flex flex-col gap-csw-xl bg-csw-gray-900 rounded-csw-lg px-csw-2xl py-csw-xl overflow-hidden">
      {deleteApiKeyStatus === 'pending' && (
        <div className="absolute top-0 right-0 size-full bg-csw-gray-900/80 rounded-csw-lg animate-pulse" />
      )}

      <header className="flex items-center justify-between w-full">
        <span className="text-csw-label-md text-csw-gray-50">API key</span>
        <span className="text-csw-label-md text-csw-gray-300 mr-auto ml-csw-xs">
          created at {formatDate(apiKey.createdAt)}
        </span>
        <button
          aria-label="Delete API key"
          className="cursor-pointer p-csw-2md"
          onClick={() => setIsConfirmingDelete(true)}>
          <Delete
            size={16}
            className="text-csw-gray-300 hover:text-csw-status-error transition-all"
          />
        </button>
      </header>

      {isConfirmingDelete && (
        <div
          role="alertdialog"
          aria-label="Confirm API key deletion"
          className="flex flex-col gap-csw-lg p-csw-2md rounded-csw-md bg-csw-gray-800">
          <span className="text-csw-label-md text-csw-gray-50">
            Delete this API key? Every widget using it will stop working. This
            can&apos;t be undone.
          </span>
          <div className="flex items-center justify-end gap-csw-md">
            <Button
              size="sm"
              variant="outlined"
              className="w-fit"
              onClick={() => setIsConfirmingDelete(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              className="w-fit"
              onClick={() => {
                setIsConfirmingDelete(false);
                deleteApiKey();
              }}>
              Delete key
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between w-full p-csw-2md rounded-csw-md bg-csw-gray-800">
        <span className="text-csw-label-md text-csw-gray-50">
          {maskApiKey(apiKey.apiKey)}
        </span>
        <button className="cursor-pointer" onClick={handleCopy}>
          {isCopied ? (
            <div className="flex items-center gap-csw-xs">
              <Check size={16} className="text-csw-status-success" />
              <span className="text-csw-label-md text-csw-status-success">
                Copied
              </span>
            </div>
          ) : (
            <Copy
              size={16}
              className="text-csw-gray-300 hover:text-csw-gray-200 transition-all"
            />
          )}
        </button>
      </div>

      <footer className="flex items-center justify-between w-full">
        <span className="text-csw-label-md text-csw-accent-200">
          {`${getPercentFromBasisPoints(valueBasedFee?.bps ?? 0)}%`}
        </span>
        <span className="text-csw-label-md text-csw-gray-300 mr-auto ml-csw-xs">
          custom fee
        </span>
        <Button
          size="sm"
          variant="outlined"
          className="w-fit"
          icon={Edit}
          onClick={() => onClickFees(apiKey)}>
          Edit fees
        </Button>
      </footer>
    </div>
  );
};
