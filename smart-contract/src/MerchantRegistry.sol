// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

error ZeroAddress();
error EmptyPublicKeyHash();
error EmptyCategoryMask();
error MerchantNotFound(uint256 merchantId);
error NotMerchantOwner(uint256 merchantId, address caller);

contract MerchantRegistry {
    struct Merchant {
        address owner;
        address payout;
        bytes32 publicKeyHash;
        string metadataURI;
        uint8 defaultCategory;
        uint32 categoryMask;
        bool active;
    }

    uint256 public merchantCount;
    mapping(uint256 merchantId => Merchant) public merchants;

    event MerchantRegistered(
        uint256 indexed merchantId, address indexed owner, bytes32 publicKeyHash, uint32 categoryMask
    );
    event MerchantUpdated(
        uint256 indexed merchantId,
        bytes32 publicKeyHash,
        string metadataURI,
        uint8 defaultCategory,
        uint32 categoryMask,
        address payout
    );
    event MerchantDeactivated(uint256 indexed merchantId);

    function register(
        bytes32 publicKeyHash,
        string calldata metadataURI,
        uint8 defaultCategory,
        uint32 categoryMask,
        address payout
    ) external returns (uint256 merchantId) {
        if (publicKeyHash == bytes32(0)) revert EmptyPublicKeyHash();
        if (categoryMask == 0) revert EmptyCategoryMask();
        if (payout == address(0)) revert ZeroAddress();

        merchantId = ++merchantCount;

        merchants[merchantId] = Merchant({
            owner: msg.sender,
            payout: payout,
            publicKeyHash: publicKeyHash,
            metadataURI: metadataURI,
            defaultCategory: defaultCategory,
            categoryMask: categoryMask,
            active: true
        });

        emit MerchantRegistered(merchantId, msg.sender, publicKeyHash, categoryMask);
    }

    function update(
        uint256 merchantId,
        bytes32 publicKeyHash,
        string calldata metadataURI,
        uint8 defaultCategory,
        uint32 categoryMask,
        address payout
    ) external {
        Merchant storage merchant = _requireMerchantOwner(merchantId, msg.sender);

        if (publicKeyHash == bytes32(0)) revert EmptyPublicKeyHash();
        if (categoryMask == 0) revert EmptyCategoryMask();
        if (payout == address(0)) revert ZeroAddress();

        merchant.publicKeyHash = publicKeyHash;
        merchant.metadataURI = metadataURI;
        merchant.defaultCategory = defaultCategory;
        merchant.categoryMask = categoryMask;
        merchant.payout = payout;

        emit MerchantUpdated(merchantId, publicKeyHash, metadataURI, defaultCategory, categoryMask, payout);
    }

    function deactivate(uint256 merchantId) external {
        Merchant storage merchant = _requireMerchantOwner(merchantId, msg.sender);

        merchant.active = false;

        emit MerchantDeactivated(merchantId);
    }

    function merchantOf(uint256 merchantId) external view returns (Merchant memory) {
        return _requireMerchant(merchantId);
    }

    function _requireMerchant(uint256 merchantId) internal view returns (Merchant storage merchant) {
        merchant = merchants[merchantId];

        if (merchant.owner == address(0)) revert MerchantNotFound(merchantId);
    }

    function _requireMerchantOwner(uint256 merchantId, address caller)
        internal
        view
        returns (Merchant storage merchant)
    {
        merchant = _requireMerchant(merchantId);

        if (merchant.owner != caller) revert NotMerchantOwner(merchantId, caller);
    }
}
