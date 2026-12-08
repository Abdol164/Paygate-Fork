// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title FeeOnTransferToken (TEST-ONLY FIXTURE)
/// @notice Local Hardhat security-test fixture simulating a deflationary/taxed ERC-20.
///         Used exclusively in `test/attack-gallery.test.js` to verify PayGate's
///         exact balance-delta check. NEVER deployed to Aevum Testnet.
contract FeeOnTransferToken is ERC20 {
    uint16 public immutable transferFeeBps;
    uint8 private immutable _customDecimals;

    constructor(uint16 transferFeeBps_, uint8 decimals_)
        ERC20("Test Taxed Token", "tTAX")
    {
        transferFeeBps = transferFeeBps_;
        _customDecimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _customDecimals;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0) && transferFeeBps > 0) {
            uint256 fee = (value * uint256(transferFeeBps)) / 10_000;
            uint256 net = value - fee;
            if (fee > 0) {
                super._update(from, address(0), fee);
            }
            super._update(from, to, net);
        } else {
            super._update(from, to, value);
        }
    }
}
